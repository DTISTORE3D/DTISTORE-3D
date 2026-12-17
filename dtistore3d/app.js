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
    initApp();
});

async function initApp() {
    // 1. Carga inmediata de tasas en vivo (ve.dolarapi.com) para que nunca se quede en "Cargando..."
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

async function fetchConfig() {
    const { data } = await supabaseClient.from('config_tienda').select('*').eq('id', 1).maybeSingle();
    if (data && data.whatsapp_number) {
        appState.whatsappNumber = data.whatsapp_number;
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
            `<option value="${r.id}" ${String(r.id) === String(active.id) ? 'selected' : ''}>${r.name} (${Number(r.value).toFixed(2)} Bs.)</option>`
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
    if (existing) {
        await supabaseClient.from('tasas_cambio').update({ value, updated_at: new Date().toISOString() }).eq('id', existing.id);
    } else {
        await supabaseClient.from('tasas_cambio').insert([{ name, value, updated_at: new Date().toISOString() }]);
    }
}

async function updateRateDB(id, newValue) {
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
    const { error } = await supabaseClient.from('tasas_cambio').delete().eq('id', id);
    if (error) {
        showToast("Error al eliminar tasa: " + error.message, "error");
    } else {
        if (appState.selectedRateId === id) appState.selectedRateId = null;
        showToast("Tasa eliminada");
        await fetchRates();
    }
}

async function saveWhatsAppConfig() {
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
        return `
            <button onclick="selectCategory('${cat.name.replace(/'/g, "\\'")}')"
                class="flex items-center gap-2 whitespace-nowrap px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border
                ${active
                    ? 'bg-brand-cyan text-brand-bg border-brand-cyan shadow-lg'
                    : 'bg-brand-card text-gray-300 border-brand-border hover:border-brand-cyan/50 hover:text-white'}">
                <i class="fa-solid ${cat.icon}"></i>
                <span>${cat.name}</span>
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
        `<option value="${c.name}">${c.name}</option>`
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
    grid.innerHTML = filtered.map(p => {
        const img = (p.images && p.images[0]) ? p.images[0] : 'https://placehold.co/600x600/1E222B/00D2FF?text=DTI.STORE3D';
        const delivery = escapeHTML(p.delivery_time || 'Bajo pedido');
        const safeName = escapeHTML(p.name);
        const safeCategory = escapeHTML(p.category);
        const safeDesc = escapeHTML(p.description || '');
        return `
            <article onclick="openProductModal('${p.id}')" class="group bg-brand-card border border-brand-border hover:border-brand-cyan/60 rounded-2xl overflow-hidden flex flex-col cursor-pointer transition-all hover:-translate-y-1 shadow-xl">
                <div class="relative aspect-square overflow-hidden bg-brand-surface">
                    <img src="${img}" alt="${safeName}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                    <span class="absolute top-3 left-3 bg-black/75 backdrop-blur-sm border border-brand-yellow/40 text-brand-yellow text-[10px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1">
                        <i class="fa-regular fa-clock"></i> ${delivery}
                    </span>
                </div>
                <div class="p-4 flex flex-col flex-grow gap-2">
                    <span class="text-[10px] uppercase tracking-wider text-brand-cyan font-semibold">${safeCategory}</span>
                    <h3 class="font-display font-bold text-white text-base leading-snug line-clamp-1">${safeName}</h3>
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
}

function openProductModal(id) {
    const p = appState.products.find(x => x.id === id);
    if (!p) return;
    const modal = document.getElementById('product-modal');
    const content = document.getElementById('product-modal-content');
    const colors = (p.colors && p.colors.length) ? [...p.colors] : appState.colors.map(c => c.name);
    if (!colors.some(c => c.toLowerCase().includes('multicolor'))) {
        colors.push('Múltiples Colores / Multicolor');
    }
    appState.modalSelectedColor = colors[0] || 'A convenir';

    const mainImg = (p.images && p.images[0]) ? p.images[0] : 'https://placehold.co/600x600/1E222B/00D2FF?text=DTI.STORE3D';
    const delivery = escapeHTML(p.delivery_time || 'A convenir');
    const safeName = escapeHTML(p.name);
    const safeCategory = escapeHTML(p.category);
    const safeDesc = escapeHTML(p.description || '');

    content.innerHTML = `
        <div class="bg-brand-bg p-4 flex flex-col gap-3">
            <img id="modal-main-img" src="${mainImg}" alt="${safeName}" class="w-full aspect-square object-cover rounded-xl border border-brand-border">
            ${(p.images && p.images.length > 1) ? `
                <div class="flex gap-2 overflow-x-auto pb-1">
                    ${p.images.map(u => `<img src="${u}" onclick="document.getElementById('modal-main-img').src='${u}'" class="w-16 h-16 object-cover rounded-lg border border-brand-border hover:border-brand-cyan cursor-pointer">`).join('')}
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

            <button onclick="orderProductWhatsApp('${p.id}')" class="mt-auto w-full bg-green-500 hover:bg-green-400 text-brand-bg font-display font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all">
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
    document.getElementById('product-modal').classList.add('hidden');
}

function orderProductWhatsApp(id) {
    const p = appState.products.find(x => x.id === id);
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
    document.getElementById('quote-modal').classList.remove('hidden');
}

function closeQuoteModal() {
    document.getElementById('quote-modal').classList.add('hidden');
}

function populateQuoteColors() {
    const sel = document.getElementById('quote-color');
    if (!sel) return;

    const colorMap = new Map();

    // 1. Agrega los colores del stock del taller (Supabase)
    appState.colors.forEach(c => {
        if (c && c.name) {
            const label = c.material ? `${c.name} (${c.material})` : c.name;
            colorMap.set(c.name.toLowerCase(), label);
        }
    });

    // 2. Sincroniza también cualquier color publicado en productos del catálogo
    appState.products.forEach(p => {
        if (Array.isArray(p.colors)) {
            p.colors.forEach(colorName => {
                const clean = String(colorName || '').trim();
                if (clean && !colorMap.has(clean.toLowerCase())) {
                    colorMap.set(clean.toLowerCase(), clean);
                }
            });
        }
    });

    // 3. Opción siempre disponible para piezas con varios colores
    if (!colorMap.has('múltiples colores / multicolor')) {
        colorMap.set('múltiples colores / multicolor', 'Múltiples Colores / Multicolor');
    }

    if (colorMap.size > 0) {
        sel.innerHTML = Array.from(colorMap.values())
            .map(label => `<option value="${label}">${label}</option>`)
            .join('');
    } else {
        sel.innerHTML = `<option value="Blanco PLA+">Blanco PLA+</option><option value="Negro Mate PLA+">Negro Mate PLA+</option><option value="Múltiples Colores / Multicolor">Múltiples Colores / Multicolor</option>`;
    }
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
            // Redimensionar para no superar el límite de 4.5 MB en Vercel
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
    const size = document.getElementById('quote-size').value;
    const color = document.getElementById('quote-color').value;
    const btn = document.getElementById('btn-submit-quote');
    const resultBox = document.getElementById('quote-result-box');
    const resultText = document.getElementById('quote-result-text');

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Analizando con Gemini IA...`;

    const activeRate = getActiveRate();
    const systemPrompt = `Eres el cotizador oficial de DTI.STORE3D en Venezuela. Tasa activa: ${activeRate.name} = ${activeRate.value} Bs/USD.
Tu tarea es dar SIEMPRE un **estimado aproximado realista en USD y Bs.**, recomendar el material (PLA+, PLA Silk, PETG o Resina HD), y calcular el **tiempo estimado de impresión + acabado + entrega tomando en cuenta el contexto real de Venezuela (margen de seguridad por posibles cortes eléctricos)**.
Al final, indica siempre de forma amable que para confirmar el **precio exacto** debe escribirnos a WhatsApp.`;

    const parts = [{
        text: `Cotiza esta pieza 3D:\n- Descripción: ${desc}\n- Tamaño aproximado: ${size}\n- Color deseado: ${color}`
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

        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No se recibió respuesta de Gemini.';
        resultText.textContent = reply;
        appState.lastQuoteSummary = `Hola DTI.STORE3D, quiero confirmar esta cotización IA:\n• Descripción: ${desc}\n• Tamaño: ${size}\n• Color: ${color}\n\nEstimado IA:\n${reply}`;
        resultBox.classList.remove('hidden');
    } catch (err) {
        resultText.textContent = `⚠️ Error al conectar con la IA: ${err.message}\n\nPor favor verifica que GEMINI_API_KEY esté configurada en Vercel.`;
        resultBox.classList.remove('hidden');
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<i class="fa-solid fa-sparkles"></i> Calcular Cotización con IA`;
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
    box.innerHTML += `<div class="bg-brand-cyan text-brand-bg font-medium rounded-2xl rounded-tr-none p-3 ml-8">${userText}</div>`;
    box.scrollTop = box.scrollHeight;

    const loadingId = 'ai-loading-' + Date.now();
    box.innerHTML += `<div id="${loadingId}" class="bg-brand-card border border-brand-border rounded-2xl rounded-tl-none p-3 text-gray-400 mr-8"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Pensando...</div>`;
    box.scrollTop = box.scrollHeight;

    appState.chatHistory.push({ role: 'user', parts: [{ text: userText }] });
    if (appState.chatHistory.length > 8) {
        appState.chatHistory = appState.chatHistory.slice(-8);
    }

    const activeRate = getActiveRate();
    const catalogSummary = appState.products.slice(0, 10).map(p => `- ${p.name} ($${p.price_usd} / ${formatVES(p.price_usd)} Bs., ${p.delivery_time})`).join('\n');
    const colorSummary = appState.colors.slice(0, 12).map(c => c.name).join(', ');

    const systemPrompt = `Eres el asesor de ventas experto de DTI.STORE3D en Venezuela.
Tasa activa: ${activeRate.name} = ${activeRate.value} Bs/USD.
Colores en stock: ${colorSummary || 'Varios colores PLA+/PETG'}.
Catálogo:\n${catalogSummary || 'Piezas personalizadas bajo pedido'}.
Reglas:
1. Responde breve, directo y persuasivo (máximo 1 corto párrafo o lista corta).
2. Si preguntan por precio personalizado, da un estimado en USD y Bs. considerando tiempos y cortes de luz en Venezuela.
3. Cierra invitando a confirmar por WhatsApp.`;

    try {
        const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: appState.chatHistory
            })
        });

        const data = await res.json();
        const loadingEl = document.getElementById(loadingId);
        if (loadingEl) loadingEl.remove();

        if (!res.ok) {
            throw new Error(data.error || `Error ${res.status}`);
        }

        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No pude generar respuesta.';
        appState.chatHistory.push({ role: 'model', parts: [{ text: reply }] });
        box.innerHTML += `<div class="bg-brand-card border border-brand-border rounded-2xl rounded-tl-none p-3 text-gray-200 mr-8 whitespace-pre-line">${reply}</div>`;
    } catch (err) {
        const loadingEl = document.getElementById(loadingId);
        if (loadingEl) loadingEl.remove();
        box.innerHTML += `<div class="bg-red-950/60 border border-red-500/40 rounded-2xl rounded-tl-none p-3 text-red-200 mr-8">Error IA: ${err.message}</div>`;
    }
    box.scrollTop = box.scrollHeight;
}

function openAdminModal() {
    document.getElementById('admin-modal').classList.remove('hidden');
    if (appState.isAdminLoggedIn) {
        showAdminDashboard();
    } else {
        document.getElementById('admin-login-view').classList.remove('hidden');
        document.getElementById('admin-dashboard-view').classList.add('hidden');
        document.getElementById('admin-logout-btn').classList.add('hidden');
    }
}

function closeAdminModal() {
    document.getElementById('admin-modal').classList.add('hidden');
}

function showAdminDashboard() {
    document.getElementById('admin-login-view').classList.add('hidden');
    document.getElementById('admin-dashboard-view').classList.remove('hidden');
    document.getElementById('admin-logout-btn').classList.remove('hidden');
    const waInput = document.getElementById('admin-whatsapp-input');
    if (waInput) waInput.value = appState.whatsappNumber;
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
    list.innerHTML = appState.rates.map(r => `
        <div class="flex items-center justify-between gap-2 bg-brand-surface border border-brand-border rounded-xl p-2.5">
            <span class="text-xs sm:text-sm font-semibold text-white truncate flex-1">${r.name}</span>
            <input type="number" step="0.01" value="${r.value}" onchange="updateRateDB('${r.id}', this.value)" class="w-24 bg-brand-card border border-brand-border rounded-lg px-2 py-1 text-xs text-brand-yellow font-bold text-right">
            <button onclick="deleteRateDB('${r.id}')" title="Eliminar tasa" class="w-8 h-8 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400 flex items-center justify-center cursor-pointer">
                <i class="fa-solid fa-trash-can text-xs"></i>
            </button>
        </div>
    `).join('');
}

function renderAdminColors() {
    const list = document.getElementById('admin-colors-list');
    const selector = document.getElementById('prod-colors-selector');
    if (list) {
        list.innerHTML = appState.colors.map(c => `
            <div class="flex items-center justify-between bg-brand-surface border border-brand-border rounded-xl p-2.5">
                <div class="flex items-center gap-2">
                    <span class="w-5 h-5 rounded-full border border-white/20" style="background:${c.hex}"></span>
                    <div>
                        <span class="text-xs font-bold text-white block leading-none">${c.name}</span>
                        <span class="text-[10px] text-gray-400">${c.material}</span>
                    </div>
                </div>
                <button onclick="deleteColorDB('${c.id}')" class="text-red-400 hover:text-red-300 text-xs cursor-pointer"><i class="fa-solid fa-trash"></i></button>
            </div>
        `).join('');
    }
    if (selector) {
        selector.innerHTML = appState.colors.map(c => `
            <label class="inline-flex items-center gap-1.5 bg-brand-card border border-brand-border rounded-lg px-2 py-1 text-[11px] text-gray-200 cursor-pointer">
                <input type="checkbox" class="prod-color-cb" value="${c.name}" checked>
                <span class="w-2.5 h-2.5 rounded-full" style="background:${c.hex}"></span> ${c.name}
            </label>
        `).join('');
    }
}

async function deleteColorDB(id) {
    await supabaseClient.from('stock_colores').delete().eq('id', id);
    await fetchColors();
}

function renderAdminProducts() {
    const list = document.getElementById('admin-products-list');
    const count = document.getElementById('admin-prod-count');
    if (count) count.textContent = appState.products.length;
    if (!list) return;

    list.innerHTML = appState.products.map(p => `
        <div class="flex items-center justify-between gap-3 bg-brand-surface border border-brand-border rounded-xl p-2.5">
            <div class="min-w-0">
                <span class="text-xs sm:text-sm font-bold text-white block truncate">${escapeHTML(p.name)}</span>
                <span class="text-[11px] text-gray-400">$${Number(p.price_usd).toFixed(2)} • ${escapeHTML(p.delivery_time)}</span>
            </div>
            <div class="flex items-center gap-1 shrink-0">
                <button onclick="editProduct('${p.id}')" title="Editar producto" class="text-brand-cyan hover:text-cyan-300 px-2 py-1 cursor-pointer"><i class="fa-solid fa-pen-to-square"></i></button>
                <button onclick="deleteProductDB('${p.id}')" title="Eliminar producto" class="text-red-400 hover:text-red-300 px-2 py-1 cursor-pointer"><i class="fa-solid fa-trash"></i></button>
            </div>
        </div>
    `).join('');
}

function editProduct(id) {
    const p = appState.products.find(x => x.id === id);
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
    const grid = document.getElementById('upload-preview-grid');
    if (grid) {
        grid.innerHTML = appState.uploadedImageUrls.map(url =>
            `<img src="${url}" class="w-full h-16 object-cover rounded-lg border border-brand-border">`
        ).join('');
    }

    document.getElementById('product-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast("Producto cargado para editar");
}

function resetProductForm() {
    const form = document.getElementById('product-form');
    if (form) form.reset();
    const editId = document.getElementById('edit-product-id');
    if (editId) editId.value = '';
    const title = document.getElementById('product-form-title');
    if (title) title.textContent = 'Publicar Producto 3D';
    appState.uploadedImageUrls = [];
    const grid = document.getElementById('upload-preview-grid');
    if (grid) grid.innerHTML = '';
}

async function deleteProductDB(id) {
    await supabaseClient.from('productos').delete().eq('id', id);
    showToast("Producto eliminado");
    await fetchProducts();
}

async function handleImageUpload(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;

    const grid = document.getElementById('upload-preview-grid');
    const submitBtn = document.querySelector('#product-form button[type="submit"]');
    const isEditing = !!document.getElementById('edit-product-id')?.value;

    if (!isEditing) {
        appState.uploadedImageUrls = [];
        if (grid) grid.innerHTML = '';
    }

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.dataset.originalText = submitBtn.textContent;
        submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Subiendo fotos...`;
    }

    try {
        for (const file of files) {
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
                    grid.innerHTML += `<img src="${data.publicUrl}" class="w-full h-16 object-cover rounded-lg border border-brand-border">`;
                }
            } else {
                showToast("Error subiendo foto: " + error.message, "error");
            }
        }
        showToast("Fotos listas");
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
        return `
            <div class="flex items-center justify-between gap-2 bg-brand-surface border border-brand-border rounded-xl p-3">
                <div class="min-w-0">
                    <span class="text-xs font-bold ${isIngreso ? 'text-green-400' : 'text-red-400'}">${isIngreso ? 'INGRESO' : 'EGRESO'} • ${s.estado}</span>
                    <span class="text-sm font-bold text-white block truncate">${s.cliente} — ${s.concepto}</span>
                    <span class="text-[11px] text-gray-400">${s.metodo_pago} ${s.telefono ? '• ' + s.telefono : ''}</span>
                </div>
                <div class="flex items-center gap-3">
                    <span class="font-display font-bold text-sm ${isIngreso ? 'text-green-400' : 'text-red-400'}">${isIngreso ? '+' : '-'}$${Number(s.monto_usd).toFixed(2)}</span>
                    <button onclick="deleteSaleDB('${s.id}')" class="text-gray-500 hover:text-red-400 cursor-pointer"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
        `;
    }).join('');
}

async function deleteSaleDB(id) {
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
        const editId = document.getElementById('edit-product-id')?.value.trim();
        const colors = Array.from(document.querySelectorAll('.prod-color-cb:checked')).map(cb => cb.value);
        const payload = {
            name: document.getElementById('prod-name').value.trim(),
            category: document.getElementById('prod-category').value,
            price_usd: parseFloat(document.getElementById('prod-price').value),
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
