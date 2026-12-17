-- Schema de homologação para as Netlify Functions do Nutri01.
-- Aplicar somente em um banco Neon de homologação vazio, nunca no Supabase.
-- Não contém nem importa dados reais de pacientes.

CREATE TABLE IF NOT EXISTS site_config (
  id integer PRIMARY KEY,
  data jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  whatsapp text NOT NULL,
  email text NOT NULL,
  birth_date date,
  objective text NOT NULL,
  service text,
  price numeric,
  date date NOT NULL,
  "time" text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT appointments_date_time_unique UNIQUE (date, "time")
);

-- Sessões revogáveis: o cookie contém um token aleatório e o banco guarda só seu HMAC.
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash char(64) PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry_idx ON admin_sessions (expires_at);

-- Limitação global de tentativas entre instâncias serverless sem guardar IP/e-mail em claro.
CREATE TABLE IF NOT EXISTS admin_login_attempts (
  key_hash char(64) PRIMARY KEY,
  window_started timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts >= 0)
);

-- Impede repetição do e-mail se um token curto for reenviado/repetido.
CREATE TABLE IF NOT EXISTS booking_notification_attempts (
  appointment_id uuid PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

-- Configuração ilustrativa apenas para teste manual de homologação, sem paciente.
-- Remova/ajuste esse bloco se importar um seed de homologação diferente.
INSERT INTO site_config (id, data) VALUES (1, '{
  "weekdays": [1, 2, 3, 4, 5],
  "timeSlotsByWeekday": {
    "1": ["08:00", "09:00", "10:00", "14:00", "15:00", "16:00"],
    "2": ["08:00", "09:00", "10:00", "14:00", "15:00", "16:00"],
    "3": ["08:00", "09:00", "10:00", "14:00", "15:00", "16:00"],
    "4": ["08:00", "09:00", "10:00", "14:00", "15:00", "16:00"],
    "5": ["08:00", "09:00", "10:00", "14:00", "15:00", "16:00"]
  },
  "blockedDates": [],
  "services": [
    {"id":"consulta","name":"Consulta nutricional com retorno","price":250},
    {"id":"consulta-treino","name":"Consulta nutricional com retorno + treino personalizado","price":300},
    {"id":"avaliacao","name":"Avaliação física","price":100}
  ],
  "minAdvanceHours": 24,
  "reservedSlots": []
}'::jsonb) ON CONFLICT (id) DO NOTHING;
