import test from 'node:test';
import assert from 'node:assert/strict';
import { isAppointmentAvailable, validateAppointmentInput } from '../netlify/functions/_shared/booking.js';

const validInput = {
  name: 'Paciente Fictício',
  whatsapp: '43999990000',
  email: 'teste@example.invalid',
  birthDate: '2000-01-02',
  objective: 'Dados fictícios para teste',
  service: 'Consulta teste',
  price: 100,
  date: '2030-01-02',
  time: '12:00',
  bookingLocation: 'online',
};

test('accepts a structurally valid fictional appointment', () => {
  assert.equal(validateAppointmentInput(validInput), null);
});

test('rejects invalid dates, email, price, and WhatsApp-booking-only locations', () => {
  assert.match(validateAppointmentInput({ ...validInput, date: '2030-02-31' }), /Data ou horário/);
  assert.match(validateAppointmentInput({ ...validInput, email: 'not-an-email' }), /E-mail/);
  assert.match(validateAppointmentInput({ ...validInput, price: -1 }), /Serviço/);
  assert.match(validateAppointmentInput({ ...validInput, bookingLocation: 'ourinhos' }), /WhatsApp/);
});

test('server availability accepts the configured São Paulo slot and blocks conflicts', () => {
  const config = {
    weekdays: [3],
    timeSlotsByWeekday: { 3: ['12:00'] },
    blockedDates: [],
    reservedSlots: [],
    minAdvanceHours: 0,
  };
  const now = new Date('2030-01-01T12:00:00.000Z');
  assert.equal(isAppointmentAvailable(config, '2030-01-02', '12:00', [], now), true);
  assert.equal(isAppointmentAvailable(config, '2030-01-02', '12:00', [{ date: '2030-01-02', time: '12:00' }], now), false);
  assert.equal(isAppointmentAvailable({ ...config, blockedDates: ['2030-01-02'] }, '2030-01-02', '12:00', [], now), false);
});
