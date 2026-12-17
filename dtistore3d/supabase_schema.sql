-- ============================================================================
-- ESQUEMA DE BASE DE DATOS PARA DTI.STORE3D (SUPABASE)
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Tabla de Configuración Global (WhatsApp oficial)
CREATE TABLE IF NOT EXISTS config_tienda (
    id INT PRIMARY KEY DEFAULT 1,
    whatsapp_number TEXT NOT NULL DEFAULT '584120000000',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO config_tienda (id, whatsapp_number) 
VALUES (1, '584120000000') 
ON CONFLICT (id) DO NOTHING;

-- 2. Tabla de Tasas de Cambio de Venezuela
CREATE TABLE IF NOT EXISTS tasas_cambio (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    value NUMERIC(12, 2) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO tasas_cambio (name, value) VALUES 
('Tasa BCV', 54.80),
('Tasa Paralelo', 64.50),
('USDT / Binance', 63.90);

-- 3. Tabla de Stock de Colores del Taller
CREATE TABLE IF NOT EXISTS stock_colores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    hex TEXT NOT NULL DEFAULT '#00D2FF',
    material TEXT NOT NULL DEFAULT 'PLA+',
    in_stock BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO stock_colores (name, hex, material, in_stock) VALUES
('Blanco', '#F8FAFC', 'PLA+', true),
('Negro Mate', '#1E293B', 'PLA+', true),
('Amarillo', '#FFD000', 'PLA+', true),
('Azul Cian', '#00D2FF', 'PLA+', true),
('Rojo Carmesí', '#EF4444', 'PLA+', true),
('Gris Espacial', '#64748B', 'PETG', true),
('Dorado Seda', '#EAB308', 'PLA Silk', true),
('Rosa Pastel', '#F472B6', 'PLA+', true);

-- 4. Tabla de Productos 3D
CREATE TABLE IF NOT EXISTS productos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price_usd NUMERIC(10, 2) NOT NULL,
    delivery_time TEXT NOT NULL,
    colors TEXT[] NOT NULL DEFAULT '{}',
    description TEXT NOT NULL,
    images TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Tabla de Reseñas y Valoraciones
CREATE TABLE IF NOT EXISTS resenas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES productos(id) ON DELETE CASCADE,
    author TEXT NOT NULL,
    rating INT CHECK (rating >= 1 AND rating <= 5) NOT NULL,
    comment TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- POLÍTICAS DE SEGURIDAD (ROW LEVEL SECURITY - RLS)
-- ============================================================================
ALTER TABLE config_tienda ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasas_cambio ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_colores ENABLE ROW LEVEL SECURITY;
ALTER TABLE productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE resenas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Lectura publica config" ON config_tienda FOR SELECT USING (true);
CREATE POLICY "Lectura publica tasas" ON tasas_cambio FOR SELECT USING (true);
CREATE POLICY "Lectura publica colores" ON stock_colores FOR SELECT USING (true);
CREATE POLICY "Lectura publica productos" ON productos FOR SELECT USING (true);
CREATE POLICY "Lectura publica resenas" ON resenas FOR SELECT USING (true);

CREATE POLICY "Insertar resenas publico" ON resenas FOR INSERT WITH CHECK (true);

CREATE POLICY "Admin todo config" ON config_tienda FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Admin todo tasas" ON tasas_cambio FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Admin todo colores" ON stock_colores FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Admin todo productos" ON productos FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Admin borrar resenas" ON resenas FOR DELETE USING (auth.role() = 'authenticated');

-- 6. Tabla de Control de Ventas, Clientes y Caja (Ingresos y Egresos)
CREATE TABLE IF NOT EXISTS movimientos_caja (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo TEXT CHECK (tipo IN ('ingreso', 'egreso')) NOT NULL DEFAULT 'ingreso',
    cliente TEXT NOT NULL,
    telefono TEXT DEFAULT '',
    concepto TEXT NOT NULL,
    monto_usd NUMERIC(10, 2) NOT NULL,
    monto_ves NUMERIC(14, 2) DEFAULT 0,
    metodo_pago TEXT NOT NULL DEFAULT 'Pago Móvil',
    estado TEXT NOT NULL DEFAULT 'Pagado',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE movimientos_caja ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin todo movimientos" ON movimientos_caja FOR ALL USING (auth.role() = 'authenticated');

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.movimientos_caja TO authenticated;
