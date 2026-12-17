import { query } from './_shared/db.js';
import { json, parseBody } from './_shared/http.js';
import { verifyBookingNotification } from './_shared/security.js';

const NOTIFY_EMAIL = 'naraorossetto@gmail.com';
const RESEND_FROM = process.env.RESEND_FROM || 'Agenda Nara Rossetto <onboarding@resend.dev>';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { sent: false });
  try {
    const input = parseBody(event);
    const id = String(input?.id || '');
    if (!UUID_RE.test(id) || !verifyBookingNotification(id, input?.token)) return json(403, { sent: false });

    const result = await query(
      `SELECT id, name, whatsapp, email, birth_date, objective, service, price,
              date::text AS date, left("time", 5) AS time, created_at
       FROM appointments WHERE id = $1::uuid LIMIT 1`,
      [id],
    );
    const appointment = result.rows[0];
    if (!appointment || Date.now() - new Date(appointment.created_at).getTime() > 20 * 60_000) {
      return json(200, { sent: false });
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) return json(200, { sent: false });
    const claim = await query(
      `INSERT INTO booking_notification_attempts (appointment_id)
       VALUES ($1::uuid)
       ON CONFLICT (appointment_id) DO NOTHING
       RETURNING appointment_id`,
      [id],
    );
    if (!claim.rowCount) return json(200, { sent: false });
    const message = buildBookingEmail(appointment);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: RESEND_FROM, to: [NOTIFY_EMAIL], ...message }),
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) {
      await query('UPDATE booking_notification_attempts SET sent_at = now() WHERE appointment_id = $1::uuid', [id]);
      return json(200, { sent: true });
    }
    return json(200, { sent: false });
  } catch {
    return json(200, { sent: false });
  }
};

export function buildBookingEmail(appointment) {
  const name = String(appointment.name || '').trim();
  const date = formatDate(appointment.date);
  const time = String(appointment.time || '').slice(0, 5);
  const lines = [
    ['Paciente', name],
    ['Data de nascimento', appointment.birth_date ? formatDate(appointment.birth_date) : ''],
    ['WhatsApp', appointment.whatsapp],
    ['E-mail', appointment.email],
    ['Serviço', appointment.service || ''],
    ['Valor', formatPrice(appointment.price)],
    ['Data', date],
    ['Horário', time],
    ['Objetivo', appointment.objective],
  ].filter(([, value]) => String(value || '').trim());
  const text = ['Novo agendamento no site.', '', ...lines.map(([label, value]) => `${label}: ${value}`)].join('\n');
  const html = `<p>Novo agendamento no site.</p><table cellpadding="6" cellspacing="0">${lines
    .map(([label, value]) => `<tr><td><strong>${escapeHtml(label)}</strong></td><td>${escapeHtml(value)}</td></tr>`)
    .join('')}</table>`;
  const safeSubjectName = name.replace(/[\r\n\t]/g, ' ').replace(/\s+/g, ' ').slice(0, 180);
  return { subject: `Novo agendamento: ${safeSubjectName} · ${date} às ${time}`, html, text };
}

function formatDate(value) {
  const [year, month, day] = String(value).slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : String(value || '');
}

function formatPrice(value) {
  if (value == null || value === '') return '';
  const price = Number(value);
  return Number.isFinite(price) ? price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '';
}

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
