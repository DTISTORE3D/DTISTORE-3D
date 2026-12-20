// ============================================================================
// APP.JS - LÓGICA COMPLETA DE DTI.STORE3D (SUPABASE + VERCEL GEMINI API)
// ============================================================================

const CATEGORIES = [
    { name: "Todos", icon: "fa-border-all" },
    { name: "Uñas, Manicura y Belleza", icon: "fa-wand-magic-sparkles" },
    { name: "Playa, Verano y Piscina", icon: "fa-umbrella-beach" },
    { name: "Decoración de Cuarto", icon: "fa-bed" },
    { name: "Decoración de Sala", icon: "fa-couch" },
    { name: "Decoración de Baño", icon: "fa-bath" },
    { name: "Posa Teléfonos y Tablets", icon: "fa-mobile-screen-button" },
    { name: "Posa Mandos y Gaming", icon: "fa-gamepad" },
    { name: "Lámparas y Litofanías", icon: "fa-lightbulb" },
    { name: "Coleccionables y Figuras", icon: "fa-dragon" },
    { name: "Juguetes Sensoriales y Fidgets", icon: "fa-shapes" },
    { name: "Oficina y Estudio", icon: "fa-laptop" },
    { name: "Cocina, Café y Bar", icon: "fa-mug-hot" },
    { name: "Llaveros y Accesorios", icon: "fa-key" },
    { name: "Macetas y Jardín", icon: "fa-seedling" },
    { name: "Repuestos y Piezas Técnicas", icon: "fa-gears" },
    { name: "Mascotas y Accesorios", icon: "fa-paw" },
    { name: "Eventos y Personalizados", icon: "fa-gift" }
];

let appState = {
    whatsappNumber: "584128920723",
    marqueeText: "⚡ FABRICACIÓN 3D BAJO PEDIDO EN VENEZUELA  •  🎨 +20 COLORES EN PLA+, PETG Y SILK  •  📦 DESCUENTOS ESPECIALES AL MAYOR  •  🚀 ENVÍOS NACIONALES  •  ✨ COTIZADOR INTELIGENTE EN LÍNEA",
    rates: [],
    selectedRateId: null,
    colors: [],
    products: [],
    sales: [],
    selectedCategory: "Todos",
    searchQuery: "",
    isAdminLoggedIn: false,
    modalSelectedColor: null,
    uploadedImageUrls: [],
    quoteImageBase64: null,
    quoteImageMime: null,
    lastQuoteSummary: "",
    chatHistory: []
};

document.addEventListener('DOMContentLoaded', () => {
    renderCategoryFilters();
    populateProductCategorySelect();
    setupEventListeners();
    initScrollReveal();
    initApp();
});

let scrollRevealObserver = null;

function initScrollReveal() {
    if (!('IntersectionObserver' in window)) {
        document.querySelectorAll('.reveal-on-scroll').forEach(el => el.classList.add('is-visible'));
        return;
    }

    if (!scrollRevealObserver) {
        scrollRevealObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    }

    document.querySelectorAll('.reveal-on-scroll:not(.is-visible)').forEach(el => {
        scrollRevealObserver.observe(el);
    });
}

async function initApp() {
    await loadFallbackRatesIfNeeded();

    if (!supabaseClient) {
        showToast("Configura tu SUPABASE_URL en supabase-config.js", "error");
        return;
    }

    try {
        const { data: { session } } = await supabaseClient.auth.getSession();
        appState.isAdminLoggedIn = !!session;
        updateAdminHeaderLabel();
    } catch (e) {
        console.warn("Sesión no disponible:", e);
    }

    await Promise.allSettled([
        fetchConfig(),
        fetchRates(),
        fetchColors(),
        fetchProducts()
    ]);

    populateQuoteColors();
    renderProductsGrid();

    if (appState.isAdminLoggedIn) {
        syncLiveBCVRates(true);
    }
}

async function loadFallbackRatesIfNeeded() {
    const headerVal = document.getElementById('header-rate-value');
    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const res = await fetch('https://ve.dolarapi.com/v1/dolares', { signal: controller.signal });
        clearTimeout(timeout);
        if (!res.ok) return;
        const dolares = await res.json();
        const liveRates = [];
        const oficial = dolares.find(d => d.fuente === 'oficial');
        const paralelo = dolares.find(d => d.fuente === 'paralelo');
        if (oficial?.promedio) liveRates.push({ id: 'live-bcv', name: 'Tasa BCV', value: Number(oficial.promedio.toFixed(2)) });
        if (paralelo?.promedio) liveRates.push({ id: 'live-paralelo', name: 'Tasa Paralelo', value: Number(paralelo.promedio.toFixed(2)) });
        if (liveRates.length && !appState.rates.length) {
            appState.rates = liveRates;
            appState.selectedRateId = liveRates[0].id;
            renderRateSelector();
            updateAdminKPIs();
        }
    } catch (e) {
        if (headerVal && !appState.rates.length) headerVal.textContent = "Sin red";
    }
}

function updateAdminHeaderLabel() {
    const label = document.getElementById('admin-btn-label');
    if (label) label.textContent = appState.isAdminLoggedIn ? "Panel Admin (Activo)" : "Acceso Admin";
}

function showToast(msg, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    const colorClass = type === 'error'
        ? 'bg-red-950/90 border-red-500/60 text-red-100'
        : 'bg-brand-card/95 border-brand-cyan/60 text-white';
    toast.className = `pointer-events-auto border ${colorClass} px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium shadow-2xl backdrop-blur-md transition-all`;
    toast.textContent = msg;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

function escapeHTML(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sanitizeURL(url) {
    const raw = String(url ?? '').trim();
    if (!raw) return 'https://placehold.co/600x600/1E222B/00D2FF?text=DTI.STORE3D';
    if (raw.startsWith('https://') || raw.startsWith('http://') || raw.startsWith('data:image/')) {
        return escapeHTML(raw);
    }
    return 'https://placehold.co/600x600/1E222B/00D2FF?text=DTI.STORE3D';
}

async function ensureAdminSession() {
    if (!supabaseClient) return false;
    const { data: { session } } = await supabaseClient.auth.getSession();
    appState.isAdminLoggedIn = !!session;
    updateAdminHeaderLabel();
    if (!session) {
        showToast("Sesión expirada. Inicia sesión nuevamente.", "error");
        openAdminModal();
        return false;
    }
    return true;
}

async function fetchConfig() {
    const savedLocal = localStorage.getItem('dti_marquee_text');
    if (savedLocal) {
        appState.marqueeText = savedLocal;
        applyMarqueeText(savedLocal);
    }

    const { data } = await supabaseClient.from('config_tienda').select('*').eq('id', 1).maybeSingle();
    if (data) {
        if (data.whatsapp_number) appState.whatsappNumber = data.whatsapp_number;
        if (data.marquee_text) {
            appState.marqueeText = data.marquee_text;
            localStorage.setItem('dti_marquee_text', data.marquee_text);
            applyMarqueeText(data.marquee_text);
        }
    }
}

function applyMarqueeText(text) {
    const el = document.getElementById('top-marquee-text');
    if (el && text) {
        el.textContent = text;
    }
}

async function saveMarqueeConfig() {
    if (!(await ensureAdminSession())) return;
    const input = document.getElementById('admin-marquee-input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) {
        showToast("Escribe un texto para la marquesina", "error");
        return;
    }

    appState.marqueeText = text;
    localStorage.setItem('dti_marquee_text', text);
    applyMarqueeText(text);

    const { error } = await supabaseClient
        .from('config_tienda')
        .upsert({ id: 1, whatsapp_number: appState.whatsappNumber, marquee_text: text, updated_at: new Date().toISOString() });

    if (error) {
        showToast("Guardado localmente (ejecuta el SQL para sincronizar en la nube): " + error.message, "error");
    } else {
        showToast("Texto de marquesina actualizado para todos los visitantes");
    }
}

async function fetchRates() {
    const headerVal = document.getElementById('header-rate-value');
    const select = document.getElementById('currency-rate-selector');

    try {
        const { data, error } = await supabaseClient
            .from('tasas_cambio')
            .select('*')
            .order('updated_at', { ascending: false });

        if (error) {
            console.warn("Error Supabase tasas:", error.message);
            if (!appState.rates.length && headerVal) headerVal.textContent = "Error tasa";
            return;
        }

        if (data && data.length > 0) {
            appState.rates = data;
            if (!appState.rates.some(r => String(r.id) === String(appState.selectedRateId))) {
                appState.selectedRateId = appState.rates[0].id;
            }
        }
        renderRateSelector();
        renderAdminRates();
        updateAdminKPIs();
    } catch (err) {
        console.warn("No se pudo conectar a Supabase:", err.message);
        if (!appState.rates.length && headerVal) headerVal.textContent = "Sin conexión";
        if (!appState.rates.length && select) select.innerHTML = `<option value="">Sin tasas</option>`;
    }
}

function getActiveRate() {
    if (!appState.rates.length) return { id: null, name: 'BCV', value: 1 };
    return appState.rates.find(r => String(r.id) === String(appState.selectedRateId)) || appState.rates[0];
}

function formatVES(usd) {
    const rate = Number(getActiveRate().value || 1);
    return (Number(usd || 0) * rate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function renderRateSelector() {
    const select = document.getElementById('currency-rate-selector');
    const headerVal = document.getElementById('header-rate-value');
    if (!appState.rates.length) {
        if (headerVal) headerVal.textContent = "Sin tasas";
        if (select) select.innerHTML = `<option value="">Sin tasas</option>`;
        return;
    }

    const active = getActiveRate();
    if (headerVal) headerVal.textContent = `1 $ = ${Number(active.value).toFixed(2)} Bs.`;
    if (select) {
        select.innerHTML = appState.rates.map(r =>
            `<option value="${escapeHTML(r.id)}" ${String(r.id) === String(active.id) ? 'selected' : ''}>${escapeHTML(r.name)} (${Number(r.value).toFixed(2)} Bs.)</option>`
        ).join('');
    }
}

async function fetchColors() {
    const { data, error } = await supabaseClient.from('stock_colores').select('*').order('name');
    if (!error) {
        appState.colors = data || [];
        renderAdminColors();
        populateQuoteColors();
        updateAdminKPIs();
    }
}

async function fetchProducts() {
    const { data, error } = await supabaseClient.from('productos').select('*').order('created_at', { ascending: false });
    if (!error) {
        appState.products = data || [];
        renderProductsGrid();
        renderAdminProducts();
        populateQuoteColors();
        updateAdminKPIs();
    }
}

async function fetchSales() {
    const { data, error } = await supabaseClient.from('movimientos_caja').select('*').order('created_at', { ascending: false });
    if (!error) {
        appState.sales = data || [];
        renderAdminSales();
    }
}

async function syncLiveBCVRates(silent = false) {
    try {
        const res = await fetch('https://ve.dolarapi.com/v1/dolares');
        if (!res.ok) return;
        const dolares = await res.json();
        const oficial = dolares.find(d => d.fuente === 'oficial');
        const paralelo = dolares.find(d => d.fuente === 'paralelo');

        if (oficial?.promedio) await upsertRateByName('Tasa BCV', Number(oficial.promedio.toFixed(2)));
        if (paralelo?.promedio) await upsertRateByName('Tasa Paralelo', Number(paralelo.promedio.toFixed(2)));

        await fetchRates();
        if (!silent) showToast("Tasas BCV / Paralelo sincronizadas en vivo");
    } catch (e) {
        if (!silent) showToast("No se pudo sincronizar BCV: " + e.message, "error");
    }
}

async function upsertRateByName(name, value) {
    const existing = appState.rates.find(r => r.name.toLowerCase() === name.toLowerCase());
    if (existing && !String(existing.id).startsWith('live-')) {
        await supabaseClient.from('tasas_cambio').update({ value, updated_at: new Date().toISOString() }).eq('id', existing.id);
    } else {
        await supabaseClient.from('tasas_cambio').insert([{ name, value, updated_at: new Date().toISOString() }]);
    }
}

async function updateRateDB(id, newValue) {
    if (!(await ensureAdminSession())) return;
    const val = parseFloat(newValue);
    if (isNaN(val) || val <= 0) return;
    const { error } = await supabaseClient
        .from('tasas_cambio')
        .update({ value: val, updated_at: new Date().toISOString() })
        .eq('id', id);

    if (error) {
        showToast("Error al actualizar tasa: " + error.message, "error");
    } else {
        showToast("Tasa actualizada");
        await fetchRates();
    }
}

async function deleteRateDB(id) {
    if (!(await ensureAdminSession())) return;
    const { error } = await supabaseClient.from('tasas_cambio').delete().eq('id', id);
    if (error) {
        showToast("Error al eliminar tasa: " + error.message, "error");
    } else {
        if (String(appState.selectedRateId) === String(id)) appState.selectedRateId = null;
        showToast("Tasa eliminada");
        await fetchRates();
    }
}

async function saveWhatsAppConfig() {
    if (!(await ensureAdminSession())) return;
    const input = document.getElementById('admin-whatsapp-input');
    if (!input) return;
    let clean = input.value.replace(/\D/g, '');
    if (clean.startsWith('04')) clean = '58' + clean.substring(1);
    if (!clean) {
        showToast("Ingresa un número válido", "error");
        return;
    }

    const { error } = await supabaseClient
        .from('config_tienda')
        .upsert({ id: 1, whatsapp_number: clean, updated_at: new Date().toISOString() });

    if (error) {
        showToast("Error al guardar WhatsApp: " + error.message, "error");
    } else {
        appState.whatsappNumber = clean;
        input.value = clean;
        updateAdminKPIs();
        showToast("WhatsApp guardado en Supabase: " + clean);
    }
}

function renderCategoryFilters() {
    const container = document.getElementById('category-filters');
    const countLabel = document.getElementById('category-count-label');
    if (countLabel) countLabel.textContent = CATEGORIES.length - 1;
    if (!container) return;

    container.innerHTML = CATEGORIES.map(cat => {
        const active = appState.selectedCategory === cat.name;
        const safeCat = escapeHTML(cat.name);
        return `
            <button data-cat="${safeCat}" onclick="selectCategory(this.dataset.cat)"
                class="flex items-center gap-2 whitespace-nowrap px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border
                ${active
                    ? 'bg-brand-cyan text-brand-bg border-brand-cyan shadow-lg'
                    : 'bg-brand-card text-gray-300 border-brand-border hover:border-brand-cyan/50 hover:text-white'}">
                <i class="fa-solid ${cat.icon}"></i>
                <span>${safeCat}</span>
            </button>
        `;
    }).join('');
}

function selectCategory(catName) {
    appState.selectedCategory = catName;
    renderCategoryFilters();
    renderProductsGrid();
}

function populateProductCategorySelect() {
    const sel = document.getElementById('prod-category');
    if (!sel) return;
    sel.innerHTML = CATEGORIES.filter(c => c.name !== "Todos").map(c =>
        `<option value="${escapeHTML(c.name)}">${escapeHTML(c.name)}</option>`
    ).join('');
}

function renderProductsGrid() {
    const grid = document.getElementById('products-grid');
    const empty = document.getElementById('empty-state');
    if (!grid) return;

    const filtered = appState.products.filter(p => {
        const matchCat = appState.selectedCategory === "Todos" || p.category === appState.selectedCategory;
        const q = appState.searchQuery.toLowerCase();
        const matchSearch = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
        return matchCat && matchSearch;
    });

    if (filtered.length === 0) {
        grid.innerHTML = '';
        if (empty) empty.classList.remove('hidden');
        return;
    }

    if (empty) empty.classList.add('hidden');
    grid.innerHTML = filtered.map((p, idx) => {
        const img = sanitizeURL(p.images && p.images[0]);
        const delivery = escapeHTML(p.delivery_time || 'Bajo pedido');
        const safeName = escapeHTML(p.name);
        const safeCategory = escapeHTML(p.category);
        const safeDesc = escapeHTML(p.description || '');
        const safeId = escapeHTML(p.id);
        const delay = Math.min((idx % 4) * 60, 240);
        return `
            <article data-id="${safeId}" onclick="openProductModal(this.dataset.id)" style="transition-delay: ${delay}ms;" class="reveal-on-scroll product-card-shine group bg-brand-card border border-brand-border hover:border-brand-cyan/60 rounded-2xl overflow-hidden flex flex-col cursor-pointer transition-all duration-300 hover:-translate-y-1.5 shadow-xl hover:shadow-cyan-500/10">
                <div class="relative aspect-square overflow-hidden bg-brand-surface">
                    <img src="${img}" alt="${safeName}" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500">
                    <span class="absolute top-3 left-3 bg-black/75 backdrop-blur-sm border border-brand-yellow/40 text-brand-yellow text-[10px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1">
                        <i class="fa-regular fa-clock"></i> ${delivery}
                    </span>
                </div>
                <div class="p-4 flex flex-col flex-grow gap-2">
                    <span class="text-[10px] uppercase tracking-wider text-brand-cyan font-semibold">${safeCategory}</span>
                    <h3 class="font-display font-bold text-white text-base leading-snug line-clamp-1 group-hover:text-brand-cyan transition-colors">${safeName}</h3>
                    <p class="text-xs text-gray-400 line-clamp-3 leading-relaxed">${safeDesc}</p>
                    <div class="flex items-center gap-1.5 text-[11px] text-amber-300/90 mt-auto pt-1">
                        <i class="fa-solid fa-truck-fast"></i>
                        <span>Impresión + entrega: <strong>${delivery}</strong></span>
                    </div>
                    <div class="flex items-end justify-between border-t border-brand-border pt-3 mt-1">
                        <div>
                            <span class="font-display font-bold text-lg text-white">$${Number(p.price_usd).toFixed(2)}</span>
                            <span class="block text-[11px] font-semibold text-brand-cyan">${formatVES(p.price_usd)} Bs.</span>
                        </div>
                        <span class="bg-brand-cyan/15 text-brand-cyan text-xs font-bold px-3 py-1.5 rounded-lg group-hover:bg-brand-cyan group-hover:text-brand-bg transition-all">Ver pieza</span>
                    </div>
                </div>
            </article>
        `;
    }).join('');

    initScrollReveal();
}

function openProductModal(id) {
    const p = appState.products.find(x => String(x.id) === String(id));
    if (!p) return;
    const modal = document.getElementById('product-modal');
    const content = document.getElementById('product-modal-content');
    const colors = (p.colors && p.colors.length) ? [...p.colors] : appState.colors.map(c => c.name);
    if (!colors.some(c => c.toLowerCase().includes('multicolor'))) {
        colors.push('Múltiples Colores / Multicolor');
    }
    appState.modalSelectedColor = colors[0] || 'A convenir';

    const mainImg = sanitizeURL(p.images && p.images[0]);
    const delivery = escapeHTML(p.delivery_time || 'A convenir');
    const safeName = escapeHTML(p.name);
    const safeCategory = escapeHTML(p.category);
    const safeDesc = escapeHTML(p.description || '');
    const safeId = escapeHTML(p.id);

    content.innerHTML = `
        <div class="bg-brand-bg p-4 flex flex-col gap-3">
            <img id="modal-main-img" src="${mainImg}" alt="${safeName}" class="w-full aspect-square object-cover rounded-xl border border-brand-border">
            ${(p.images && p.images.length > 1) ? `
                <div class="flex gap-2 overflow-x-auto pb-1">
                    ${p.images.map(u => {
                        const safeThumb = sanitizeURL(u);
                        return `<img src="${safeThumb}" data-full="${safeThumb}" onclick="document.getElementById('modal-main-img').src=this.dataset.full" class="w-16 h-16 object-cover rounded-lg border border-brand-border hover:border-brand-cyan cursor-pointer">`;
                    }).join('')}
                </div>` : ''}
        </div>
        <div class="p-6 flex flex-col gap-4">
            <div>
                <span class="text-xs uppercase tracking-wider text-brand-cyan font-bold">${safeCategory}</span>
                <h2 class="font-display font-bold text-2xl text-white mt-1">${safeName}</h2>
            </div>

            <div class="bg-brand-card border border-brand-border rounded-xl p-3 flex items-center justify-between">
                <div>
                    <span class="text-[10px] uppercase text-gray-400 font-semibold block">Precio USD</span>
                    <span class="font-display font-bold text-2xl text-white">$${Number(p.price_usd).toFixed(2)}</span>
                </div>
                <div class="text-right">
                    <span class="text-[10px] uppercase text-gray-400 font-semibold block">${escapeHTML(getActiveRate().name)}</span>
                    <span class="font-display font-bold text-lg text-brand-cyan">${formatVES(p.price_usd)} Bs.</span>
                </div>
            </div>

            <div class="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200 flex items-start gap-2">
                <i class="fa-regular fa-clock mt-0.5 text-brand-yellow"></i>
                <span><strong>Tiempo estimado: ${delivery}.</strong> Incluye impresión bajo pedido, acabado y entrega.</span>
            </div>

            <div>
                <span class="text-xs font-bold uppercase text-gray-300 block mb-2">Color disponible</span>
                <div class="flex flex-wrap gap-2">
                    ${colors.map((c, idx) => `
                        <button type="button" data-color="${escapeHTML(c)}" onclick="selectModalColor(this, this.dataset.color)"
                            class="modal-color-btn px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer
                            ${idx === 0 ? 'bg-brand-cyan text-brand-bg border-brand-cyan' : 'bg-brand-card text-gray-300 border-brand-border'}">
                            ${escapeHTML(c)}
                        </button>
                    `).join('')}
                </div>
            </div>

            <div class="text-xs sm:text-sm text-gray-300 leading-relaxed whitespace-pre-line border-t border-brand-border pt-3">${safeDesc}</div>

            <button data-id="${safeId}" onclick="orderProductWhatsApp(this.dataset.id)" class="mt-auto w-full bg-green-500 hover:bg-green-400 text-brand-bg font-display font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all">
                <i class="fa-brands fa-whatsapp text-xl"></i> Comprar por WhatsApp
            </button>
        </div>
    `;

    modal.classList.remove('hidden');
}

function selectModalColor(btn, color) {
    appState.modalSelectedColor = color;
    document.querySelectorAll('.modal-color-btn').forEach(b => {
        b.classList.remove('bg-brand-cyan', 'text-brand-bg', 'border-brand-cyan');
        b.classList.add('bg-brand-card', 'text-gray-300', 'border-brand-border');
    });
    btn.classList.remove('bg-brand-card', 'text-gray-300', 'border-brand-border');
    btn.classList.add('bg-brand-cyan', 'text-brand-bg', 'border-brand-cyan');
}

function closeProductModal() {
    document.getElementById('product-modal')?.classList.add('hidden');
}

function orderProductWhatsApp(id) {
    const p = appState.products.find(x => String(x.id) === String(id));
    if (!p) return;
    const msg = `¡Hola DTI.STORE3D! Quiero pedir:\n\n• *Pieza:* ${p.name}\n• *Color:* ${appState.modalSelectedColor}\n• *Precio:* $${Number(p.price_usd).toFixed(2)} (${formatVES(p.price_usd)} Bs. a ${getActiveRate().name})\n• *Tiempo estimado:* ${p.delivery_time}`;
    window.open(`https://wa.me/${appState.whatsappNumber}?text=${encodeURIComponent(msg)}`, '_blank');
}

function openCustomOrderWhatsApp() {
    const msg = "¡Hola DTI.STORE3D! Tengo una idea de impresión 3D personalizada y me gustaría cotizarla.";
    window.open(`https://wa.me/${appState.whatsappNumber}?text=${encodeURIComponent(msg)}`, '_blank');
}

function openQuoteModal() {
    populateQuoteColors();
    toggleCustomQuoteFields();
    document.getElementById('quote-modal')?.classList.remove('hidden');
}

function toggleCustomQuoteFields() {
    const sizeSelect = document.getElementById('quote-size');
    const customSizeInput = document.getElementById('quote-custom-size');
    if (sizeSelect && customSizeInput) {
        if (sizeSelect.value === 'custom') {
            customSizeInput.classList.remove('hidden');
            customSizeInput.required = true;
        } else {
            customSizeInput.classList.add('hidden');
            customSizeInput.required = false;
        }
    }

    const qtySelect = document.getElementById('quote-quantity-type');
    const wholesaleInput = document.getElementById('quote-wholesale-qty');
    if (qtySelect && wholesaleInput) {
        if (qtySelect.value.includes('Mayor')) {
            wholesaleInput.classList.remove('hidden');
            wholesaleInput.required = true;
        } else {
            wholesaleInput.classList.add('hidden');
            wholesaleInput.required = false;
        }
    }
}

function closeQuoteModal() {
    document.getElementById('quote-modal')?.classList.add('hidden');
}

function populateQuoteColors() {
    const sel = document.getElementById('quote-color');
    if (!sel) return;
    const colorNames = appState.colors.length
        ? appState.colors.map(c => c.name)
        : ['Blanco', 'Negro Mate', 'Azul Cian', 'Amarillo', 'Rojo Carmesí'];
    if (!colorNames.some(c => c.toLowerCase().includes('multicolor'))) {
        colorNames.push('Múltiples Colores / Multicolor');
    }
    sel.innerHTML = colorNames.map(name => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join('');
}

function previewQuoteImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const label = document.getElementById('quote-file-label');
    const preview = document.getElementById('quote-image-preview');
    if (label) label.textContent = file.name;

    const reader = new FileReader();
    reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
            const maxDim = 800;
            let width = img.width;
            let height = img.height;
            if (width > height && width > maxDim) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
            } else if (height > maxDim) {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);

            const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.75);
            preview.src = compressedDataUrl;
            preview.classList.remove('hidden');
            appState.quoteImageMime = 'image/jpeg';
            appState.quoteImageBase64 = compressedDataUrl.split(',')[1];
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

async function handleQuoteSubmit(e) {
    e.preventDefault();
    const desc = document.getElementById('quote-desc').value.trim();
    const sizeSelect = document.getElementById('quote-size').value;
    const customSize = document.getElementById('quote-custom-size')?.value.trim();
    const size = (sizeSelect === 'custom' && customSize) ? `Personalizado (${customSize})` : sizeSelect;

    const qtyType = document.getElementById('quote-quantity-type')?.value || '1 Pieza (Detal)';
    const wholesaleQty = document.getElementById('quote-wholesale-qty')?.value.trim();
    const modality = qtyType.includes('Mayor')
        ? `Al Mayor (${wholesaleQty ? wholesaleQty + ' piezas' : 'cantidad por definir'} — aplica descuento por volumen)`
        : '1 Pieza (Detal)';

    const color = document.getElementById('quote-color').value;
    const btn = document.getElementById('btn-submit-quote');
    const resultBox = document.getElementById('quote-result-box');
    const resultText = document.getElementById('quote-result-text');

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Analizando pieza...`;

    const activeRate = getActiveRate();
    const waDisplay = `+${appState.whatsappNumber}`;
    const systemPrompt = `Eres el cotizador oficial de DTI.STORE3D en Venezuela. Tasa activa: ${activeRate.name} = ${activeRate.value} Bs/USD.
Reglas obligatorias para tu respuesta:
1. Da SIEMPRE un **estimado aproximado realista en USD y Bs.** (si es pedido **Al Mayor**, aclara que el precio unitario baja considerablemente por volumen y da un rango estimado referencial).
2. Recomienda el material ideal (PLA+, PLA Silk, PETG o Resina HD) y calcula el **tiempo estimado de impresión + acabado + entrega tomando en cuenta el contexto real de Venezuela (margen de seguridad por posibles cortes eléctricos)**.
3. Cierra SIEMPRE de forma obligatoria y destacada indicando que este es un monto aproximado y que debe terminar de cotizar directamente en nuestro **WhatsApp oficial (${waDisplay})** usando el botón verde de abajo para que nuestro equipo le dé el **precio final exacto** y cierre su pedido.`;

    const parts = [{
        text: `Cotiza esta pieza 3D:\n- Descripción: ${desc}\n- Tamaño: ${size}\n- Modalidad / Cantidad: ${modality}\n- Color deseado: ${color}`
    }];

    if (appState.quoteImageBase64) {
        parts.push({
            inlineData: {
                mimeType: appState.quoteImageMime || 'image/jpeg',
                data: appState.quoteImageBase64
            }
        });
    }

    try {
        const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: 'user', parts }]
            })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || `Error del servidor (${res.status})`);
        }

        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No se recibió respuesta del cotizador.';
        const whatsappReminder = `\n\n📲 *Para terminar de cotizar y darte el precio final exacto*, escríbenos directo a nuestro WhatsApp: *${waDisplay}* (pulsa el botón verde de abajo).`;
        resultText.textContent = reply.includes(appState.whatsappNumber) ? reply : reply + whatsappReminder;
        appState.lastQuoteSummary = `Hola DTI.STORE3D, quiero terminar de cotizar y confirmar el precio final de esta pieza:\n• Descripción: ${desc}\n• Tamaño: ${size}\n• Modalidad: ${modality}\n• Color: ${color}\n\nEstimado Cotizador:\n${reply}`;
        resultBox.classList.remove('hidden');
    } catch (err) {
        resultText.textContent = `⚠️ Error al conectar con el cotizador: ${err.message}\n\n📲 Termina de cotizar directo en nuestro WhatsApp (+${appState.whatsappNumber}) usando el botón verde de abajo para darte el precio final.`;
        appState.lastQuoteSummary = `Hola DTI.STORE3D, quiero cotizar esta pieza 3D:\n• Descripción: ${desc}\n• Tamaño: ${size}\n• Modalidad: ${modality}\n• Color: ${color}`;
        resultBox.classList.remove('hidden');
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<i class="fa-solid fa-sparkles"></i> Calcular Cotización al Instante`;
    }
}

function sendQuoteToWhatsApp() {
    const msg = appState.lastQuoteSummary || "¡Hola DTI.STORE3D! Quiero confirmar una cotización de impresión 3D.";
    window.open(`https://wa.me/${appState.whatsappNumber}?text=${encodeURIComponent(msg)}`, '_blank');
}

function toggleAIChat() {
    const win = document.getElementById('ai-chat-window');
    const teaser = document.getElementById('ai-chat-teaser');
    if (teaser) teaser.classList.add('hidden');
    if (win) win.classList.toggle('hidden');
}

async function handleAIChatSubmit(e) {
    e.preventDefault();
    const input = document.getElementById('ai-chat-input');
    const box = document.getElementById('ai-chat-messages');
    const userText = input.value.trim();
    if (!userText) return;

    input.value = '';
    box.innerHTML += `<div class="bg-brand-cyan text-brand-bg font-medium rounded-2xl rounded-tr-none p-3 ml-8">${escapeHTML(userText)}</div>`;
    box.scrollTop = box.scrollHeight;

    const loadingId = 'ai-loading-' + Date.now();
    box.innerHTML += `<div id="${loadingId}" class="bg-brand-card border border-brand-border rounded-2xl rounded-tl-none p-3 text-gray-400 mr-8"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Pensando...</div>`;
    box.scrollTop = box.scrollHeight;

    appState.chatHistory.push({ role: 'user', parts: [{ text: userText }] });
    if (appState.chatHistory.length > 6) {
        appState.chatHistory = appState.chatHistory.slice(-6);
    }

    const activeRate = getActiveRate();
    const catalogSummary = appState.products.slice(0, 8).map(p => `- ${p.name} ($${p.price_usd} / ${formatVES(p.price_usd)} Bs., ${p.delivery_time})`).join('\n');
    const colorSummary = appState.colors.slice(0, 10).map(c => c.name).join(', ');

    const systemPrompt = `Eres el asesor de ventas experto de DTI.STORE3D en Venezuela.
Tasa activa: ${activeRate.name} = ${activeRate.value} Bs/USD.
Colores en stock: ${colorSummary || 'Varios colores PLA+/PETG y Múltiples Colores'}.
Catálogo:\n${catalogSummary || 'Piezas personalizadas bajo pedido'}.
Reglas:
1. Responde muy rápido, breve y persuasivo (máximo 3-4 líneas).
2. Si preguntan por precio personalizado, da un estimado en USD y Bs. considerando tiempos y cortes de luz en Venezuela.
3. Cierra invitando a confirmar por WhatsApp.`;

    const controller = new AbortController();
    const clientTimeout = setTimeout(() => controller.abort(), 18000);

    try {
        const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: appState.chatHistory
            })
        });
        clearTimeout(clientTimeout);

        const data = await res.json();
        const loadingEl = document.getElementById(loadingId);
        if (loadingEl) loadingEl.remove();

        if (!res.ok) {
            throw new Error(data.error || `Error ${res.status}`);
        }

        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No pude generar respuesta.';
        appState.chatHistory.push({ role: 'model', parts: [{ text: reply }] });
        box.innerHTML += `<div class="bg-brand-card border border-brand-border rounded-2xl rounded-tl-none p-3 text-gray-200 mr-8 whitespace-pre-line">${escapeHTML(reply)}</div>`;
    } catch (err) {
        clearTimeout(clientTimeout);
        const loadingEl = document.getElementById(loadingId);
        if (loadingEl) loadingEl.remove();
        if (appState.chatHistory.length && appState.chatHistory[appState.chatHistory.length - 1].role === 'user') {
            appState.chatHistory.pop();
        }
        box.innerHTML += `
            <div class="bg-brand-card border border-brand-yellow/40 rounded-2xl rounded-tl-none p-3 text-gray-200 mr-8 space-y-2">
                <p>Hay alta demanda en el asistente en este instante. ¡Pero te atendemos al momento por WhatsApp!</p>
                <button type="button" onclick="openCustomOrderWhatsApp()" class="w-full bg-green-500 hover:bg-green-400 text-brand-bg font-bold text-xs py-2 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer">
                    <i class="fa-brands fa-whatsapp"></i> Continuar en WhatsApp
                </button>
            </div>`;
    }
    box.scrollTop = box.scrollHeight;
}

function openAdminModal() {
    document.getElementById('admin-modal')?.classList.remove('hidden');
    if (appState.isAdminLoggedIn) {
        showAdminDashboard();
    } else {
        document.getElementById('admin-login-view')?.classList.remove('hidden');
        document.getElementById('admin-dashboard-view')?.classList.add('hidden');
        document.getElementById('admin-logout-btn')?.classList.add('hidden');
    }
}

function closeAdminModal() {
    document.getElementById('admin-modal')?.classList.add('hidden');
}

function showAdminDashboard() {
    document.getElementById('admin-login-view')?.classList.add('hidden');
    document.getElementById('admin-dashboard-view')?.classList.remove('hidden');
    document.getElementById('admin-logout-btn')?.classList.remove('hidden');
    const waInput = document.getElementById('admin-whatsapp-input');
    if (waInput) waInput.value = appState.whatsappNumber;
    const marqueeInput = document.getElementById('admin-marquee-input');
    if (marqueeInput) marqueeInput.value = appState.marqueeText;
    renderAdminRates();
    renderAdminColors();
    renderAdminProducts();
    updateAdminKPIs();
}

async function adminLogout() {
    await supabaseClient.auth.signOut();
    appState.isAdminLoggedIn = false;
    updateAdminHeaderLabel();
    closeAdminModal();
    showToast("Sesión cerrada");
}

function switchAdminTab(tab) {
    ['rates', 'colors', 'products', 'sales', 'reviews'].forEach(t => {
        const el = document.getElementById(`admin-tab-${t}`);
        const btn = document.getElementById(`tab-btn-${t}`);
        if (el) el.classList.add('hidden');
        if (btn) {
            btn.classList.remove('bg-brand-cyan', 'text-brand-bg');
            btn.classList.add('bg-brand-card', 'text-gray-300', 'border', 'border-brand-border');
        }
    });
    const activeEl = document.getElementById(`admin-tab-${tab}`);
    const activeBtn = document.getElementById(`tab-btn-${tab}`);
    if (activeEl) activeEl.classList.remove('hidden');
    if (activeBtn) {
        activeBtn.classList.add('bg-brand-cyan', 'text-brand-bg');
        activeBtn.classList.remove('bg-brand-card', 'text-gray-300', 'border', 'border-brand-border');
    }
    if (tab === 'sales') fetchSales();
}

function updateAdminKPIs() {
    const pCount = document.getElementById('kpi-products-count');
    const cCount = document.getElementById('kpi-colors-count');
    const rVal = document.getElementById('kpi-active-rate');
    const waEl = document.getElementById('kpi-whatsapp');
    if (pCount) pCount.textContent = appState.products.length;
    if (cCount) cCount.textContent = appState.colors.filter(c => c.in_stock).length;
    if (rVal) rVal.textContent = `${Number(getActiveRate().value).toFixed(2)} Bs.`;
    if (waEl) waEl.textContent = appState.whatsappNumber;
}

function renderAdminRates() {
    const list = document.getElementById('admin-rates-list');
    if (!list) return;
    if (!appState.rates.length) {
        list.innerHTML = `<p class="text-xs text-gray-400">No hay tasas registradas aún. Pulsa "Sync BCV".</p>`;
        return;
    }
    list.innerHTML = appState.rates.map(r => {
        const safeId = escapeHTML(r.id);
        return `
        <div class="flex items-center justify-between gap-2 bg-brand-surface border border-brand-border rounded-xl p-2.5">
            <span class="text-xs sm:text-sm font-semibold text-white truncate flex-1">${escapeHTML(r.name)}</span>
            <input type="number" step="0.01" value="${Number(r.value)}" data-id="${safeId}" onchange="updateRateDB(this.dataset.id, this.value)" class="w-24 bg-brand-card border border-brand-border rounded-lg px-2 py-1 text-xs text-brand-yellow font-bold text-right">
            <button data-id="${safeId}" onclick="deleteRateDB(this.dataset.id)" title="Eliminar tasa" class="w-8 h-8 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400 flex items-center justify-center cursor-pointer">
                <i class="fa-solid fa-trash-can text-xs"></i>
            </button>
        </div>
    `;
    }).join('');
}

function renderAdminColors() {
    const list = document.getElementById('admin-colors-list');
    const selector = document.getElementById('prod-colors-selector');
    if (list) {
        list.innerHTML = appState.colors.map(c => {
            const safeHex = /^#[0-9A-Fa-f]{6}$/.test(c.hex || '') ? c.hex : '#00D2FF';
            const safeId = escapeHTML(c.id);
            return `
            <div class="flex items-center justify-between bg-brand-surface border border-brand-border rounded-xl p-2.5">
                <div class="flex items-center gap-2">
                    <span class="w-5 h-5 rounded-full border border-white/20" style="background:${safeHex}"></span>
                    <div>
                        <span class="text-xs font-bold text-white block leading-none">${escapeHTML(c.name)}</span>
                        <span class="text-[10px] text-gray-400">${escapeHTML(c.material)}</span>
                    </div>
                </div>
                <button data-id="${safeId}" onclick="deleteColorDB(this.dataset.id)" class="text-red-400 hover:text-red-300 text-xs cursor-pointer"><i class="fa-solid fa-trash"></i></button>
            </div>
        `;
        }).join('');
    }
    if (selector) {
        selector.innerHTML = appState.colors.map(c => {
            const safeHex = /^#[0-9A-Fa-f]{6}$/.test(c.hex || '') ? c.hex : '#00D2FF';
            const safeName = escapeHTML(c.name);
            return `
            <label class="inline-flex items-center gap-1.5 bg-brand-card border border-brand-border rounded-lg px-2 py-1 text-[11px] text-gray-200 cursor-pointer">
                <input type="checkbox" class="prod-color-cb" value="${safeName}" checked>
                <span class="w-2.5 h-2.5 rounded-full" style="background:${safeHex}"></span> ${safeName}
            </label>
        `;
        }).join('');
    }
}

async function deleteColorDB(id) {
    if (!(await ensureAdminSession())) return;
    await supabaseClient.from('stock_colores').delete().eq('id', id);
    await fetchColors();
}

function renderAdminProducts() {
    const list = document.getElementById('admin-products-list');
    const count = document.getElementById('admin-prod-count');
    if (count) count.textContent = appState.products.length;
    if (!list) return;

    list.innerHTML = appState.products.map(p => {
        const safeId = escapeHTML(p.id);
        return `
        <div class="flex items-center justify-between gap-3 bg-brand-surface border border-brand-border rounded-xl p-2.5">
            <div class="min-w-0">
                <span class="text-xs sm:text-sm font-bold text-white block truncate">${escapeHTML(p.name)}</span>
                <span class="text-[11px] text-gray-400">$${Number(p.price_usd).toFixed(2)} • ${escapeHTML(p.delivery_time)}</span>
            </div>
            <div class="flex items-center gap-1 shrink-0">
                <button data-id="${safeId}" onclick="editProduct(this.dataset.id)" title="Editar producto" class="text-brand-cyan hover:text-cyan-300 px-2 py-1 cursor-pointer"><i class="fa-solid fa-pen-to-square"></i></button>
                <button data-id="${safeId}" onclick="deleteProductDB(this.dataset.id)" title="Eliminar producto" class="text-red-400 hover:text-red-300 px-2 py-1 cursor-pointer"><i class="fa-solid fa-trash"></i></button>
            </div>
        </div>
    `;
    }).join('');
}

function editProduct(id) {
    const p = appState.products.find(x => String(x.id) === String(id));
    if (!p) return;

    document.getElementById('edit-product-id').value = p.id;
    document.getElementById('prod-name').value = p.name || '';
    document.getElementById('prod-category').value = p.category || '';
    document.getElementById('prod-price').value = p.price_usd || '';
    document.getElementById('prod-delivery').value = p.delivery_time || '';
    document.getElementById('prod-desc').value = p.description || '';

    const title = document.getElementById('product-form-title');
    if (title) title.textContent = `Editando: ${p.name}`;

    const prodColors = Array.isArray(p.colors) ? p.colors : [];
    document.querySelectorAll('.prod-color-cb').forEach(cb => {
        cb.checked = prodColors.includes(cb.value);
    });

    appState.uploadedImageUrls = Array.isArray(p.images) ? [...p.images] : [];
    updateImageUploadSwitch(appState.uploadedImageUrls.length > 0 ? 'ready' : 'idle', appState.uploadedImageUrls.length);
    const grid = document.getElementById('upload-preview-grid');
    if (grid) {
        grid.innerHTML = appState.uploadedImageUrls.map(url =>
            `<img src="${sanitizeURL(url)}" class="w-full h-16 object-cover rounded-lg border border-brand-border">`
        ).join('');
    }

    document.getElementById('product-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast("Producto cargado para editar");
}

function updateImageUploadSwitch(state, count = 0) {
    const box = document.getElementById('image-upload-status');
    const text = document.getElementById('image-status-text');
    const pill = document.getElementById('image-status-pill');
    const dot = document.getElementById('image-status-dot');
    if (!box || !text || !pill || !dot) return;

    if (state === 'uploading') {
        box.className = 'flex items-center justify-between bg-amber-500/10 border border-amber-500/40 rounded-xl px-3 py-2 text-xs';
        text.className = 'text-amber-300 font-semibold';
        text.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Subiendo imagen... espera';
        pill.className = 'w-9 h-5 rounded-full bg-amber-500/40 p-0.5 flex items-center transition-all';
        dot.className = 'w-4 h-4 rounded-full bg-amber-300 translate-x-2 transition-transform';
    } else if (state === 'ready') {
        box.className = 'flex items-center justify-between bg-green-500/15 border border-green-500/50 rounded-xl px-3 py-2 text-xs';
        text.className = 'text-green-400 font-bold';
        text.innerHTML = `<i class="fa-solid fa-circle-check mr-1"></i> Lista (${count} foto${count === 1 ? '' : 's'}) — ¡Ya puedes publicar!`;
        pill.className = 'w-9 h-5 rounded-full bg-green-500 p-0.5 flex items-center transition-all';
        dot.className = 'w-4 h-4 rounded-full bg-white translate-x-4 transition-transform';
    } else {
        box.className = 'flex items-center justify-between bg-brand-surface border border-brand-border rounded-xl px-3 py-2 text-xs';
        text.className = 'text-gray-400 font-medium';
        text.textContent = 'Sin fotos cargadas aún';
        pill.className = 'w-9 h-5 rounded-full bg-gray-700 p-0.5 flex items-center transition-all';
        dot.className = 'w-4 h-4 rounded-full bg-gray-400 translate-x-0 transition-transform';
    }
}

function resetProductForm() {
    const form = document.getElementById('product-form');
    if (form) form.reset();
    const editId = document.getElementById('edit-product-id');
    if (editId) editId.value = '';
    const title = document.getElementById('product-form-title');
    if (title) title.textContent = 'Publicar Producto 3D';
    appState.uploadedImageUrls = [];
    updateImageUploadSwitch('idle');
    const grid = document.getElementById('upload-preview-grid');
    if (grid) grid.innerHTML = '';
}

async function deleteProductDB(id) {
    if (!(await ensureAdminSession())) return;
    await supabaseClient.from('productos').delete().eq('id', id);
    showToast("Producto eliminado");
    await fetchProducts();
}

async function handleImageUpload(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    if (!(await ensureAdminSession())) return;

    const grid = document.getElementById('upload-preview-grid');
    const submitBtn = document.querySelector('#product-form button[type="submit"]');
    const isEditing = !!document.getElementById('edit-product-id')?.value;

    if (!isEditing) {
        appState.uploadedImageUrls = [];
        if (grid) grid.innerHTML = '';
    }

    updateImageUploadSwitch('uploading');

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.dataset.originalText = submitBtn.textContent;
        submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Subiendo fotos...`;
    }

    try {
        for (const file of files) {
            if (!file.type.startsWith('image/')) {
                showToast(`Archivo inválido (${file.name}): solo se permiten imágenes`, "error");
                continue;
            }
            if (file.size > 8 * 1024 * 1024) {
                showToast(`Imagen muy pesada (${file.name}): máximo 8 MB`, "error");
                continue;
            }

            const safeFileName = file.name
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-zA-Z0-9._-]/g, '_');
            const fileName = `${Date.now()}_${safeFileName}`;

            const { error } = await supabaseClient.storage.from('productos-3d').upload(fileName, file);
            if (!error) {
                const { data } = supabaseClient.storage.from('productos-3d').getPublicUrl(fileName);
                appState.uploadedImageUrls.push(data.publicUrl);
                if (grid) {
                    grid.innerHTML += `<img src="${sanitizeURL(data.publicUrl)}" class="w-full h-16 object-cover rounded-lg border border-brand-border">`;
                }
            } else {
                showToast("Error subiendo foto: " + error.message, "error");
            }
        }
        if (appState.uploadedImageUrls.length > 0) {
            updateImageUploadSwitch('ready', appState.uploadedImageUrls.length);
            showToast("Imagen cargada — ¡Ya puedes publicar!");
        } else {
            updateImageUploadSwitch('idle');
        }
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = submitBtn.dataset.originalText || 'Guardar Producto';
        }
    }
}

function renderAdminSales() {
    const list = document.getElementById('admin-sales-list');
    const count = document.getElementById('sales-count');
    const totalInEl = document.getElementById('sales-total-in');
    const totalOutEl = document.getElementById('sales-total-out');
    const netEl = document.getElementById('sales-net-balance');

    let totalIn = 0;
    let totalOut = 0;
    appState.sales.forEach(s => {
        if (s.tipo === 'ingreso') totalIn += Number(s.monto_usd || 0);
        else totalOut += Number(s.monto_usd || 0);
    });

    if (totalInEl) totalInEl.textContent = `$${totalIn.toFixed(2)}`;
    if (totalOutEl) totalOutEl.textContent = `$${totalOut.toFixed(2)}`;
    if (netEl) netEl.textContent = `$${(totalIn - totalOut).toFixed(2)}`;
    if (count) count.textContent = appState.sales.length;

    if (!list) return;
    if (!appState.sales.length) {
        list.innerHTML = `<p class="text-xs text-gray-400">No hay movimientos registrados aún.</p>`;
        return;
    }

    list.innerHTML = appState.sales.map(s => {
        const isIngreso = s.tipo === 'ingreso';
        const safeId = escapeHTML(s.id);
        return `
            <div class="flex items-center justify-between gap-2 bg-brand-surface border border-brand-border rounded-xl p-3">
                <div class="min-w-0">
                    <span class="text-xs font-bold ${isIngreso ? 'text-green-400' : 'text-red-400'}">${isIngreso ? 'INGRESO' : 'EGRESO'} • ${escapeHTML(s.estado)}</span>
                    <span class="text-sm font-bold text-white block truncate">${escapeHTML(s.cliente)} — ${escapeHTML(s.concepto)}</span>
                    <span class="text-[11px] text-gray-400">${escapeHTML(s.metodo_pago)} ${s.telefono ? '• ' + escapeHTML(s.telefono) : ''}</span>
                </div>
                <div class="flex items-center gap-3">
                    <span class="font-display font-bold text-sm ${isIngreso ? 'text-green-400' : 'text-red-400'}">${isIngreso ? '+' : '-'}$${Number(s.monto_usd).toFixed(2)}</span>
                    <button data-id="${safeId}" onclick="deleteSaleDB(this.dataset.id)" class="text-gray-500 hover:text-red-400 cursor-pointer"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
        `;
    }).join('');
}

async function deleteSaleDB(id) {
    if (!(await ensureAdminSession())) return;
    await supabaseClient.from('movimientos_caja').delete().eq('id', id);
    await fetchSales();
}

function setupEventListeners() {
    document.getElementById('currency-rate-selector')?.addEventListener('change', (e) => {
        appState.selectedRateId = e.target.value;
        renderRateSelector();
        renderProductsGrid();
        updateAdminKPIs();
    });

    document.getElementById('search-input')?.addEventListener('input', (e) => {
        appState.searchQuery = e.target.value;
        renderProductsGrid();
    });

    document.getElementById('ai-quote-form')?.addEventListener('submit', handleQuoteSubmit);
    document.getElementById('ai-chat-form')?.addEventListener('submit', handleAIChatSubmit);

    document.getElementById('admin-login-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('admin-email').value;
        const password = document.getElementById('admin-password').value;
        const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) {
            showToast("Error de acceso: " + error.message, "error");
        } else {
            appState.isAdminLoggedIn = true;
            updateAdminHeaderLabel();
            showAdminDashboard();
            showToast("¡Bienvenido Admin!");
        }
    });

    document.getElementById('add-rate-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!(await ensureAdminSession())) return;
        const name = document.getElementById('new-rate-name').value.trim();
        const value = parseFloat(document.getElementById('new-rate-value').value);
        const { error } = await supabaseClient.from('tasas_cambio').insert([{ name, value, updated_at: new Date().toISOString() }]);
        if (error) {
            showToast("Error al añadir tasa: " + error.message, "error");
        } else {
            e.target.reset();
            showToast("Tasa añadida");
            await fetchRates();
        }
    });

    document.getElementById('add-stock-color-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!(await ensureAdminSession())) return;
        const name = document.getElementById('stock-color-name').value.trim();
        const hex = document.getElementById('stock-color-hex').value;
        const material = document.getElementById('stock-color-material').value;
        const { error } = await supabaseClient.from('stock_colores').insert([{ name, hex, material, in_stock: true }]);
        if (error) {
            showToast("Error al agregar color: " + error.message, "error");
        } else {
            e.target.reset();
            showToast("Color añadido");
            await fetchColors();
        }
    });

    document.getElementById('product-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!(await ensureAdminSession())) return;

        const editId = document.getElementById('edit-product-id')?.value.trim();
        const colors = Array.from(document.querySelectorAll('.prod-color-cb:checked')).map(cb => cb.value);
        const price = parseFloat(document.getElementById('prod-price').value);
        if (isNaN(price) || price < 0) {
            showToast("Ingresa un precio válido", "error");
            return;
        }

        const payload = {
            name: document.getElementById('prod-name').value.trim(),
            category: document.getElementById('prod-category').value,
            price_usd: price,
            delivery_time: document.getElementById('prod-delivery').value.trim(),
            description: document.getElementById('prod-desc').value.trim(),
            colors,
            images: appState.uploadedImageUrls
        };

        let error;
        if (editId) {
            const res = await supabaseClient.from('productos').update(payload).eq('id', editId);
            error = res.error;
        } else {
            const res = await supabaseClient.from('productos').insert([payload]);
            error = res.error;
        }

        if (error) {
            showToast("Error al guardar producto: " + error.message, "error");
        } else {
            resetProductForm();
            showToast(editId ? "Producto actualizado correctamente" : "Producto publicado en el catálogo");
            await fetchProducts();
        }
    });

    document.getElementById('sale-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!(await ensureAdminSession())) return;
        const usd = parseFloat(document.getElementById('sale-usd').value);
        const payload = {
            tipo: document.getElementById('sale-type').value,
            cliente: document.getElementById('sale-client').value.trim(),
            telefono: document.getElementById('sale-phone').value.trim(),
            concepto: document.getElementById('sale-concept').value.trim(),
            monto_usd: usd,
            monto_ves: usd * Number(getActiveRate().value || 1),
            metodo_pago: document.getElementById('sale-method').value,
            estado: document.getElementById('sale-status').value
        };
        const { error } = await supabaseClient.from('movimientos_caja').insert([payload]);
        if (error) {
            showToast("Error al guardar movimiento: " + error.message, "error");
        } else {
            e.target.reset();
            showToast("Movimiento registrado");
            await fetchSales();
        }
    });
}
