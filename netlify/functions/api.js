import { query } from './_shared/db.js';
import { assertOrigin, loginAdmin, logoutAdmin, requireAdmin, secureCookieOptions } from './_shared/admin-auth.js';
import { isAppointmentAvailable, objectiveWithLocation, validateAppointmentInput } from './_shared/booking.js';
import { errorResponse, json, normalizedPath, parseBody } from './_shared/http.js';
import { cookieHeader, signBookingNotification } from './_shared/security.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONFIG_KEYS = ['weekdays', 'timeSlotsByWeekday', 'blockedDates', 'services', 'minAdvanceHours', 'reservedSlots'];

export const handler = async (event) => {
  try {
    const path = normalizedPath(event);
    const method = event.httpMethod || 'GET';

    if (path === '/public/schedule' && method === 'GET') return await publicSchedule();
    if (path === '/public/appointments' && method === 'POST') return await createAppointment(event);
    if (path === '/admin/session' && method === 'GET') {
      await requireAdmin(event);
      return json(200, { authenticated: true });
    }
    if (path === '/admin/session' && method === 'POST') return await createSession(event);
    if (path === '/admin/session' && method === 'DELETE') return await deleteSession(event);

    if (path === '/admin/appointments' && method === 'GET') {
      await requireAdmin(event);
      return await listAppointments();
    }
    const appointmentMatch = path.match(/^\/admin\/appointments\/([^/]+)$/);
    if (appointmentMatch && method === 'DELETE') {
      await requireAdmin(event);
      assertOrigin(event);
      return await cancelAppointment(decodeURIComponent(appointmentMatch[1]));
    }
    if (path === '/admin/config' && method === 'GET') {
      await requireAdmin(event);
      return await fetchConfig();
    }
    if (path === '/admin/config' && method === 'PUT') {
      await requireAdmin(event);
      assertOrigin(event);
      return await saveConfig(parseBody(event));
    }
    return json(404, { error: 'Endpoint não encontrado.' });
  } catch (error) {
    const response = errorResponse(error);
    if (error?.retryAfter) response.headers['Retry-After'] = String(error.retryAfter);
    if (error?.statusCode === 401 && event.httpMethod === 'DELETE') {
      response.headers['Set-Cookie'] = cookieHeader('', { ...secureCookieOptions(event), maxAge: 0 });
    }
    return response;
  }
};

async function publicSchedule() {
  const [configResult, slotsResult] = await Promise.all([
    query('SELECT data FROM site_config WHERE id = $1 LIMIT 1', [1]),
    query(`SELECT date::text AS date, left("time", 5) AS time
           FROM appointments
           WHERE date >= (now() AT TIME ZONE 'America/Sao_Paulo')::date`),
  ]);
  if (!configResult.rowCount) return json(503, { error: 'A agenda ainda não foi configurada.' });
  return json(200, {
    config: configResult.rows[0].data,
    booked: slotsResult.rows,
  });
}

async function createAppointment(event) {
  assertOrigin(event);
  const input = parseBody(event);
  const validationError = validateAppointmentInput(input);
  if (validationError) return json(400, { error: validationError });

  const configResult = await query('SELECT data FROM site_config WHERE id = $1 LIMIT 1', [1]);
  const config = configResult.rows[0]?.data;
  if (!config) return json(503, { error: 'A agenda ainda não foi configurada.' });
  const selectedService = config.services?.find((service) => service.name === input.service && Number(service.price) === input.price);
  if (!selectedService) return json(400, { error: 'O serviço selecionado não está disponível.' });

  const bookedResult = await query(
    `SELECT date::text AS date, left("time", 5) AS time
     FROM appointments WHERE date = $1::date`,
    [input.date],
  );
  if (!isAppointmentAvailable(config, input.date, input.time, bookedResult.rows)) {
    return json(409, { error: 'Este horário acabou de ser reservado. Por favor, escolha outro horário.' });
  }

  const inserted = await query(
    `INSERT INTO appointments (name, whatsapp, email, birth_date, objective, service, price, date, "time")
     VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8::date, $9)
     RETURNING id`,
    [input.name.trim(), input.whatsapp.trim(), input.email.trim(), input.birthDate, objectiveWithLocation(input), selectedService.name, selectedService.price, input.date, input.time],
  );
  const appointmentId = inserted.rows[0].id;
  const expiresAt = Date.now() + 2 * 60_000;
  return json(201, {
    success: true,
    id: appointmentId,
    notificationToken: signBookingNotification(appointmentId, expiresAt),
  });
}

async function createSession(event) {
  const input = parseBody(event);
  const { token } = await loginAdmin(event, input);
  return json(200, { authenticated: true }, {
    'Set-Cookie': cookieHeader(token, secureCookieOptions(event)),
  });
}

async function deleteSession(event) {
  await logoutAdmin(event);
  return json(200, { authenticated: false }, {
    'Set-Cookie': cookieHeader('', { ...secureCookieOptions(event), maxAge: 0 }),
  });
}

async function listAppointments() {
  const result = await query(
    `SELECT id, name, whatsapp, email, birth_date, objective, service, price,
            date::text AS date, left("time", 5) AS time, created_at
     FROM appointments ORDER BY date ASC, "time" ASC`,
  );
  return json(200, { appointments: result.rows });
}

async function cancelAppointment(id) {
  if (!UUID_RE.test(id)) return json(400, { error: 'Identificador de agendamento inválido.' });
  const result = await query('DELETE FROM appointments WHERE id = $1::uuid', [id]);
  if (!result.rowCount) return json(404, { error: 'Agendamento não encontrado.' });
  return json(200, { success: true });
}

async function fetchConfig() {
  const result = await query('SELECT data FROM site_config WHERE id = $1 LIMIT 1', [1]);
  if (!result.rowCount) return json(404, { error: 'Configuração da agenda não encontrada.' });
  return json(200, { config: result.rows[0].data });
}

async function saveConfig(config) {
  if (!config || CONFIG_KEYS.some((key) => !(key in config))) return json(400, { error: 'Configuração inválida.' });
  if (!Array.isArray(config.weekdays) || config.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) return json(400, { error: 'Dias de atendimento inválidos.' });
  if (!config.timeSlotsByWeekday || typeof config.timeSlotsByWeekday !== 'object' || Array.isArray(config.timeSlotsByWeekday)) return json(400, { error: 'Horários inválidos.' });
  if (!Array.isArray(config.blockedDates) || !Array.isArray(config.services) || !Array.isArray(config.reservedSlots)) return json(400, { error: 'Configuração inválida.' });
  if (!Number.isFinite(config.minAdvanceHours) || config.minAdvanceHours < 0 || config.minAdvanceHours > 8760) return json(400, { error: 'Antecedência mínima inválida.' });
  if (config.services.length > 50 || config.blockedDates.length > 1000 || config.reservedSlots.length > 5000) return json(400, { error: 'Configuração excede os limites permitidos.' });
  if (JSON.stringify(config).length > 100_000) return json(400, { error: 'Configuração excede o limite permitido.' });
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  for (const slots of Object.values(config.timeSlotsByWeekday)) {
    if (!Array.isArray(slots) || slots.length > 100 || slots.some((time) => typeof time !== 'string' || !timePattern.test(time))) return json(400, { error: 'Horários inválidos.' });
  }
  if (config.blockedDates.some((date) => typeof date !== 'string' || !datePattern.test(date))) return json(400, { error: 'Datas bloqueadas inválidas.' });
  if (config.reservedSlots.some((slot) => !slot || typeof slot.date !== 'string' || !datePattern.test(slot.date) || typeof slot.time !== 'string' || !timePattern.test(slot.time))) return json(400, { error: 'Horários reservados inválidos.' });
  if (config.services.some((service) => !service || typeof service.id !== 'string' || service.id.length > 100 || typeof service.name !== 'string' || !service.name.trim() || service.name.length > 200 || !Number.isFinite(service.price) || service.price < 0 || service.price > 1_000_000)) return json(400, { error: 'Serviços inválidos.' });
  const result = await query('UPDATE site_config SET data = $1::jsonb WHERE id = $2', [JSON.stringify(config), 1]);
  if (!result.rowCount) return json(404, { error: 'Configuração da agenda não encontrada.' });
  return json(200, { success: true });
}
