const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const SITE_LOCATIONS = {
  online: '[Online] ',
  'ribeirao-claro': '[Ribeirão Claro] ',
};
const ZONE = 'America/Sao_Paulo';

function validDate(value) {
  if (!DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateAppointmentInput(input) {
  if (!input || typeof input !== 'object') return 'Dados do agendamento inválidos.';
  const requiredStrings = ['name', 'whatsapp', 'email', 'birthDate', 'objective', 'service'];
  if (requiredStrings.some((key) => typeof input[key] !== 'string' || !input[key].trim())) return 'Preencha todos os campos obrigatórios.';
  if (input.name.trim().length < 3 || input.name.length > 200) return 'Nome inválido.';
  if (input.whatsapp.replace(/\D/g, '').length < 10 || input.whatsapp.length > 40) return 'WhatsApp inválido.';
  if (!EMAIL_RE.test(input.email) || input.email.length > 254) return 'E-mail inválido.';
  if (!validDate(input.birthDate) || input.birthDate < '1900-01-01' || input.birthDate > todayInSaoPaulo()) return 'Data de nascimento inválida.';
  if (input.objective.length > 3000 || input.service.length > 200) return 'Dados do agendamento excedem o limite permitido.';
  if (typeof input.price !== 'number' || !Number.isFinite(input.price) || input.price < 0 || input.price > 1_000_000) return 'Serviço inválido.';
  if (!validDate(input.date) || !TIME_RE.test(input.time)) return 'Data ou horário inválido.';
  if (input.bookingLocation && !Object.hasOwn(SITE_LOCATIONS, input.bookingLocation)) return 'Esta localidade exige agendamento pelo WhatsApp da clínica.';
  return null;
}

function zonedParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

export function todayInSaoPaulo(now = new Date()) {
  const p = zonedParts(now);
  return `${p.year}-${p.month}-${p.day}`;
}

function wallTimeToEpoch(date, time) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 3; i += 1) {
    const p = zonedParts(new Date(guess));
    const displayed = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
    guess += target - displayed;
  }
  return guess;
}

export function isAppointmentAvailable(config, date, time, booked, now = new Date()) {
  if (!config || !validDate(date) || !TIME_RE.test(time)) return false;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (date < todayInSaoPaulo(now) || !Array.isArray(config.weekdays) || !config.weekdays.includes(weekday)) return false;
  if (config.blockedDates?.includes(date)) return false;
  if (!config.timeSlotsByWeekday?.[weekday]?.includes(time)) return false;
  if (config.reservedSlots?.some((slot) => slot.date === date && slot.time === time)) return false;
  if (booked.some((slot) => slot.date === date && String(slot.time).slice(0, 5) === time)) return false;
  const advance = Math.max(0, Number(config.minAdvanceHours) || 0) * 60 * 60 * 1000;
  return wallTimeToEpoch(date, time) > now.getTime() + advance;
}

export function objectiveWithLocation(input) {
  const prefix = SITE_LOCATIONS[input.bookingLocation] || '';
  const objective = input.objective.trim();
  return objective.startsWith(prefix) ? objective : `${prefix}${objective}`;
}
