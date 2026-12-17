// Camada de dados do sistema de agendamento. O navegador acessa somente a
// API same-origin; segredos e conexão PostgreSQL permanecem nas Functions.

import {
  BookingLocationId,
  isSiteBookingLocation,
  SITE_BOOKING_REJECTED_ERROR,
} from './booking-locations';

export interface Appointment {
  id: string;
  name: string;
  whatsapp: string;
  email: string;
  /** Data de nascimento (YYYY-MM-DD). Ausente nos agendamentos anteriores a este campo. */
  birthDate?: string;
  objective: string;
  /** Serviço escolhido e valor no momento do agendamento */
  service?: string;
  price?: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  createdAt: string;
}

export interface Service {
  id: string;
  name: string;
  price: number;
}

export interface ReservedSlot {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
}

/** Horários por dia da semana (chave 0 = domingo ... 6 = sábado) */
export type TimeSlotsByWeekday = Record<number, string[]>;

export interface ScheduleConfig {
  /** Dias da semana em que há atendimento (0 = domingo ... 6 = sábado) */
  weekdays: number[];
  /** Horários de atendimento por dia da semana (HH:mm) */
  timeSlotsByWeekday: TimeSlotsByWeekday;
  /** Datas específicas bloqueadas (feriados, férias etc.) - YYYY-MM-DD */
  blockedDates: string[];
  /** Serviços oferecidos, com valores */
  services: Service[];
  /** Antecedência mínima (em horas) exigida para um agendamento */
  minAdvanceHours: number;
  /** Horários reservados pela profissional para uso próprio */
  reservedSlots: ReservedSlot[];
}

export interface BookedSlot {
  date: string;
  time: string;
}

/** Dados necessários para calcular a disponibilidade pública */
export interface ScheduleData {
  config: ScheduleConfig;
  booked: BookedSlot[];
}

const DEFAULT_SERVICES: Service[] = [
  { id: 'consulta', name: 'Consulta nutricional com retorno', price: 250 },
  { id: 'consulta-treino', name: 'Consulta nutricional com retorno + treino personalizado', price: 300 },
  { id: 'avaliacao', name: 'Avaliação física', price: 100 },
];

const DEFAULT_WEEKDAY_SLOTS = ['08:00', '09:00', '10:00', '14:00', '15:00', '16:00'];

function buildDefaultTimeSlotsByWeekday(weekdays: number[]): TimeSlotsByWeekday {
  const result: TimeSlotsByWeekday = {};
  for (const day of weekdays) {
    result[day] = [...DEFAULT_WEEKDAY_SLOTS];
  }
  return result;
}

const DEFAULT_CONFIG: ScheduleConfig = {
  weekdays: [1, 2, 3, 4, 5],
  timeSlotsByWeekday: buildDefaultTimeSlotsByWeekday([1, 2, 3, 4, 5]),
  blockedDates: [],
  services: DEFAULT_SERVICES,
  minAdvanceHours: 24,
  reservedSlots: [],
};

// ---------- Utilitários de data ----------

export function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDateBR(s: string): string {
  const d = parseDateStr(s);
  return d.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function formatDateShortBR(s: string): string {
  const d = parseDateStr(s);
  return d.toLocaleDateString('pt-BR');
}

export function formatPriceBR(price: number): string {
  return price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function todayStr(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function dateTimeInSaoPaulo(date: string, time: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 3; i += 1) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(guess));
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    const displayed = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute), Number(values.second));
    guess += target - displayed;
  }
  return new Date(guess);
}

function normalizeTime(t: unknown): string {
  return String(t).slice(0, 5);
}

function normalizeTimeSlotsByWeekday(parsed: any, weekdays: number[]): TimeSlotsByWeekday {
  if (parsed?.timeSlotsByWeekday && typeof parsed.timeSlotsByWeekday === 'object') {
    const result: TimeSlotsByWeekday = {};
    for (const [key, value] of Object.entries(parsed.timeSlotsByWeekday)) {
      const day = Number(key);
      if (Number.isInteger(day) && day >= 0 && day <= 6 && Array.isArray(value)) {
        result[day] = [...new Set(value.map(normalizeTime))].sort();
      }
    }
    return result;
  }

  // Formato antigo: um único array de horários para todos os dias liberados
  const legacySlots =
    Array.isArray(parsed?.timeSlots) && parsed.timeSlots.length > 0
      ? [...new Set(parsed.timeSlots.map(normalizeTime))].sort()
      : [...DEFAULT_WEEKDAY_SLOTS];
  const days = weekdays.length > 0 ? weekdays : DEFAULT_CONFIG.weekdays;
  return Object.fromEntries(days.map((day: number) => [day, [...legacySlots]]));
}

/** Horários cadastrados para um dia da semana (0–6). */
export function getTimeSlotsForWeekday(config: ScheduleConfig, weekday: number): string[] {
  return config.timeSlotsByWeekday[weekday] ?? [];
}

/** Horários cadastrados para uma data (YYYY-MM-DD). */
export function getTimeSlotsForDate(config: ScheduleConfig, dateStr: string): string[] {
  return getTimeSlotsForWeekday(config, parseDateStr(dateStr).getDay());
}

function normalizeConfig(parsed: any): ScheduleConfig {
  if (!parsed || typeof parsed !== 'object') {
    return {
      ...DEFAULT_CONFIG,
      timeSlotsByWeekday: buildDefaultTimeSlotsByWeekday(DEFAULT_CONFIG.weekdays),
      blockedDates: [],
      reservedSlots: [],
      services: [...DEFAULT_SERVICES],
    };
  }
  const weekdays = Array.isArray(parsed.weekdays) ? parsed.weekdays : DEFAULT_CONFIG.weekdays;
  return {
    weekdays,
    timeSlotsByWeekday: normalizeTimeSlotsByWeekday(parsed, weekdays),
    blockedDates: Array.isArray(parsed.blockedDates) ? parsed.blockedDates : [],
    services:
      Array.isArray(parsed.services) && parsed.services.length > 0
        ? parsed.services
        : DEFAULT_SERVICES,
    minAdvanceHours:
      typeof parsed.minAdvanceHours === 'number' && parsed.minAdvanceHours >= 0
        ? parsed.minAdvanceHours
        : DEFAULT_CONFIG.minAdvanceHours,
    reservedSlots: Array.isArray(parsed.reservedSlots) ? parsed.reservedSlots : [],
  };
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || 'Não foi possível concluir a solicitação.') as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return body as T;
}

// ---------- Carregamento de dados ----------

export async function fetchConfig(): Promise<ScheduleConfig> {
  const result = await apiRequest<{ config: ScheduleConfig }>('/admin/config');
  return normalizeConfig(result.config);
}

async function saveConfigData(config: ScheduleConfig): Promise<void> {
  await apiRequest('/admin/config', { method: 'PUT', body: JSON.stringify(config) });
}

/** Dados públicos: configuração + horários já ocupados (sem dados pessoais). */
export async function fetchPublicData(): Promise<ScheduleData> {
  return apiRequest<ScheduleData>('/public/schedule');
}

// ---------- Disponibilidade (cálculos puros, sem rede) ----------

/** O dia está habilitado para atendimento (sem considerar horários ocupados)? */
export function isDayAvailable(dateStr: string, config: ScheduleConfig): boolean {
  if (dateStr < todayStr()) return false;
  if (config.blockedDates.includes(dateStr)) return false;
  const weekday = parseDateStr(dateStr).getDay();
  return config.weekdays.includes(weekday);
}

/**
 * Horários livres de um dia, já removendo:
 * - horários agendados por pacientes
 * - horários reservados pela profissional para uso próprio
 * - horários que não respeitam a antecedência mínima configurada
 */
export function getAvailableTimes(data: ScheduleData, dateStr: string): string[] {
  const { config, booked } = data;
  if (!isDayAvailable(dateStr, config)) return [];

  const taken = new Set(booked.filter((b) => b.date === dateStr).map((b) => b.time));
  const reserved = new Set(
    config.reservedSlots.filter((r) => r.date === dateStr).map((r) => r.time)
  );

  // Usa America/Sao_Paulo de forma consistente com o servidor.
  const earliest = Date.now() + config.minAdvanceHours * 60 * 60 * 1000;

  const slots = getTimeSlotsForDate(config, dateStr).filter((t) => {
    if (taken.has(t) || reserved.has(t)) return false;
    const slotDateTime = dateTimeInSaoPaulo(dateStr, t);
    return slotDateTime.getTime() > earliest;
  });

  return slots.sort();
}

/** O dia tem pelo menos um horário livre? */
export function dayHasFreeSlots(data: ScheduleData, dateStr: string): boolean {
  return getAvailableTimes(data, dateStr).length > 0;
}

// ---------- Agendamentos ----------

const SLOT_TAKEN_ERROR =
  'Este horário acabou de ser reservado. Por favor, escolha outro horário.';

export async function bookAppointment(input: {
  name: string;
  whatsapp: string;
  email: string;
  birthDate: string;
  objective: string;
  service: string;
  price: number;
  date: string;
  time: string;
  bookingLocation?: BookingLocationId;
}): Promise<{ success: boolean; error?: string }> {
  if (input.bookingLocation && !isSiteBookingLocation(input.bookingLocation)) {
    return { success: false, error: SITE_BOOKING_REJECTED_ERROR };
  }

  // Validação local melhora a resposta visual; o servidor sempre revalida.
  const data = await fetchPublicData();
  if (!getAvailableTimes(data, input.date).includes(input.time)) {
    return { success: false, error: SLOT_TAKEN_ERROR };
  }

  try {
    const result = await apiRequest<{ success: true; id: string; notificationToken: string }>('/public/appointments', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (result.id && result.notificationToken) notifyNutritionist(result.id, result.notificationToken);
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não foi possível agendar. Tente novamente.';
    return { success: false, error: message };
  }
}

/** Avisa a nutricionista por e-mail. Falha aqui não desfaz o agendamento. */
function notifyNutritionist(appointmentId: string, notificationToken: string): void {
  void fetch('/api/notify-booking', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: appointmentId, token: notificationToken }),
    keepalive: true,
  }).catch(() => undefined);
}

/** Lê a data de nascimento sem alterar o texto dos agendamentos antigos. */
function readBirthDate(
  birthDate: unknown,
  objective: unknown
): { birthDate?: string; objective: string } {
  const text = String(objective ?? '');
  if (birthDate) {
    return { birthDate: String(birthDate).slice(0, 10), objective: text };
  }
  const match = text.match(/^Nascimento: (\d{2})\/(\d{2})\/(\d{4}) \| ([\s\S]*)$/);
  if (!match) return { objective: text };
  return {
    birthDate: `${match[3]}-${match[2]}-${match[1]}`,
    objective: match[4],
  };
}

/** Lista completa de agendamentos (somente painel admin). */
export async function fetchAppointments(): Promise<Appointment[]> {
  const { appointments } = await apiRequest<{ appointments: any[] }>('/admin/appointments');
  return appointments.map((r: any) => ({
    id: String(r.id),
    name: r.name,
    whatsapp: r.whatsapp,
    email: r.email,
    ...readBirthDate(r.birth_date, r.objective),
    service: r.service ?? undefined,
    price: r.price != null ? Number(r.price) : undefined,
    date: String(r.date),
    time: normalizeTime(r.time),
    createdAt: r.created_at,
  }));
}

export async function cancelAppointment(id: string): Promise<void> {
  await apiRequest(`/admin/appointments/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ---------- Mutações de configuração (admin) ----------

async function mutateConfig(
  mutator: (cfg: ScheduleConfig) => ScheduleConfig
): Promise<ScheduleConfig> {
  const cfg = await fetchConfig();
  const next = mutator(cfg);
  await saveConfigData(next);
  return next;
}

export function addTimeSlot(weekday: number, time: string): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => {
    const current = getTimeSlotsForWeekday(cfg, weekday);
    return {
      ...cfg,
      timeSlotsByWeekday: {
        ...cfg.timeSlotsByWeekday,
        [weekday]: current.includes(time) ? current : [...current, time].sort(),
      },
    };
  });
}

export function removeTimeSlot(weekday: number, time: string): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({
    ...cfg,
    timeSlotsByWeekday: {
      ...cfg.timeSlotsByWeekday,
      [weekday]: getTimeSlotsForWeekday(cfg, weekday).filter((t) => t !== time),
    },
  }));
}

export function editTimeSlot(
  weekday: number,
  oldTime: string,
  newTime: string
): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({
    ...cfg,
    timeSlotsByWeekday: {
      ...cfg.timeSlotsByWeekday,
      [weekday]: getTimeSlotsForWeekday(cfg, weekday)
        .map((t) => (t === oldTime ? newTime : t))
        .filter((t, i, arr) => arr.indexOf(t) === i)
        .sort(),
    },
  }));
}

export function setWeekdays(weekdays: number[]): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({ ...cfg, weekdays }));
}

export function blockDate(dateStr: string): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({
    ...cfg,
    blockedDates: cfg.blockedDates.includes(dateStr)
      ? cfg.blockedDates
      : [...cfg.blockedDates, dateStr].sort(),
  }));
}

export function unblockDate(dateStr: string): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({
    ...cfg,
    blockedDates: cfg.blockedDates.filter((d) => d !== dateStr),
  }));
}

/** Bloqueia um período inteiro (férias). */
export function blockDateRange(startStr: string, endStr: string): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => {
    const blocked = new Set(cfg.blockedDates);
    const end = parseDateStr(endStr);
    for (let d = parseDateStr(startStr); d <= end; d.setDate(d.getDate() + 1)) {
      blocked.add(toDateStr(d));
    }
    return { ...cfg, blockedDates: Array.from(blocked).sort() };
  });
}

export function setMinAdvanceHours(hours: number): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({ ...cfg, minAdvanceHours: Math.max(0, hours) }));
}

export function reserveSlot(date: string, time: string): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({
    ...cfg,
    reservedSlots: cfg.reservedSlots.some((r) => r.date === date && r.time === time)
      ? cfg.reservedSlots
      : [...cfg.reservedSlots, { date, time }],
  }));
}

export function unreserveSlot(date: string, time: string): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({
    ...cfg,
    reservedSlots: cfg.reservedSlots.filter((r) => !(r.date === date && r.time === time)),
  }));
}

export function addService(name: string, price: number): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({
    ...cfg,
    services: [
      ...cfg.services,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: name.trim(), price },
    ],
  }));
}

export function updateService(id: string, name: string, price: number): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({
    ...cfg,
    services: cfg.services.map((s) => (s.id === id ? { ...s, name: name.trim(), price } : s)),
  }));
}

export function removeService(id: string): Promise<ScheduleConfig> {
  return mutateConfig((cfg) => ({
    ...cfg,
    services: cfg.services.filter((s) => s.id !== id),
  }));
}

// ---------- Autenticação do painel ----------
// Login fixo no front (não usa Supabase Auth). O Supabase só persiste dados.

export async function login(user: string, password: string): Promise<boolean> {
  try {
    await apiRequest('/admin/session', { method: 'POST', body: JSON.stringify({ email: user, password }) });
    return true;
  } catch (error) {
    if ((error as Error & { status?: number }).status === 401) return false;
    throw error;
  }
}

export async function logout(): Promise<void> {
  await apiRequest('/admin/session', { method: 'DELETE' });
}

export async function checkLoggedIn(): Promise<boolean> {
  try {
    await apiRequest('/admin/session');
    return true;
  } catch (error) {
    if ((error as Error & { status?: number }).status === 401) return false;
    throw error;
  }
}
