/* manage-ai.js: تب «دستیار هوشمند» (فقط manage.html)
 * وابستگی‌ها: api.js، ui.js (UI)، jalali.js (formatJalali, jalaliInputToGregorianISO, initJalaliPickers).
 * این فایل باید بعد از jalali.js و قبل از اسکریپت inline لود شود.
 * در manage.html: loadAiTab() را هنگام باز شدن تب ai صدا بزن.
 */
(function () {
    const { html, raw } = UI;
    const $ = id => document.getElementById(id);

    const KIND_LABEL = { expense: 'حسابداری ‹ هزینه', income: 'حسابداری ‹ درآمد', inventory: 'انبار', unknown: 'نامشخص' };
    const INV_TYPES = { purchase: 'خرید', return: 'برگشت به انبار', adjustment: 'تنظیم موجودی (موجودی نهایی)', waste: 'ضایعات', damage: 'خرابی', manual_out: 'خروج دستی' };

    let history = [];        // تاریخچه‌ی گفت‌وگو فقط در همین صفحه (با رفرش پاک می‌شود)
    let draft = null;        // پیش‌نویس فعلی
    let missing = [];
    let items = [];          // کالاهای انبار
    let built = false;
    let busy = false;

    // ارقام فارسی و جداکننده را به عدد معمولی تبدیل می‌کند
    const en = s => String(s == null ? '' : s)
        .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
        .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
        .replace(/[,٬،\s]/g, '');
    const digits = s => String(s == null ? '' : s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
    const fa = n => Number(n).toLocaleString('fa-IR', { maximumFractionDigits: 3 });

    function build() {
        if (built) return;
        built = true;
        $('tab-ai').innerHTML = html`
            <div class="ui-card">
                <p class="cs-hint" style="margin:0 0 10px;">
                    بنویس چه شده؛ مثلاً «امروز ۲ میلیون شیر از لبنیات صبح خریدم، فاکتور ۱۲۳۴» یا «۱۰ کیلو قهوه خریدم ۳ میلیون». دستیار تشخیص می‌دهد برای حسابداری است یا انبار و فقط یک <b>پیش‌نویس</b> می‌سازد؛ تا دکمه‌ی «ثبت» را نزنی چیزی ذخیره نمی‌شود.
                </p>
                <div id="aiMsgs" style="display:flex; flex-direction:column; gap:8px; max-height:300px; overflow:auto; margin-bottom:10px;"></div>
                <div id="aiDraft" hidden></div>
                <textarea id="aiInput" rows="2" maxlength="1000" placeholder="اینجا بنویس…" style="width:100%; box-sizing:border-box;"></textarea>
                <div style="display:flex; gap:8px; margin-top:8px;">
                    <button type="button" class="ui-btn" id="aiSend">ارسال</button>
                    <button type="button" class="ui-btn ui-outline" id="aiReset">گفت‌وگوی جدید</button>
                </div>
            </div>`;
        $('aiSend').addEventListener('click', send);
        $('aiReset').addEventListener('click', reset);
        $('aiInput').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); });
    }

    function addMsg(role, text) {
        const box = $('aiMsgs');
        const mine = role === 'user';
        const el = document.createElement('div');
        el.style.cssText = `align-self:${mine ? 'flex-start' : 'flex-end'}; max-width:88%; padding:8px 12px; border-radius:12px; font-size:13px; line-height:1.8; white-space:pre-wrap; ` +
            (mine ? 'background:var(--ui-surface-2,#f1ead9);' : 'background:#fff; border:1px solid var(--ui-border,#d8cdb8);');
        el.textContent = text;
        box.appendChild(el);
        box.scrollTop = box.scrollHeight;
    }

    function reset() {
        history = []; draft = null; missing = [];
        $('aiMsgs').innerHTML = '';
        $('aiDraft').hidden = true; $('aiDraft').innerHTML = '';
        $('aiInput').value = '';
    }

    // مقادیر فعلی کارت (برای اصلاح با چت)
    function collect() {
        const card = $('aiDraft');
        if (card.hidden || !draft) return null;
        const g = f => { const el = card.querySelector(`[data-f="${f}"]`); return el ? (el.type === 'checkbox' ? el.checked : el.value.trim()) : undefined; };
        const out = { kind: g('kind') || draft.kind };
        ['category_name', 'description', 'vendor', 'invoice_number', 'note', 'inv_type'].forEach(f => { const v = g(f); if (v) out[f] = v; });
        ['amount', 'quantity', 'total_price', 'item_id'].forEach(f => { const v = g(f); if (v) out[f] = Number(en(v)); });
        if (g('no_invoice')) out.no_invoice = true;
        const d = g('occurred_at');
        if (d) { const iso = jalaliInputToGregorianISO(d); if (iso) out.occurred_at = iso; }
        return out;
    }

    async function send() {
        if (busy) return;
        const text = $('aiInput').value.trim();
        if (!text) return;
        busy = true; $('aiSend').disabled = true; $('aiSend').textContent = 'در حال تحلیل…';
        addMsg('user', text);
        $('aiInput').value = '';
        try {
            if (items.length === 0) { try { items = await api.get('/inventory-items'); } catch (e) { /* بدون کالا هم کار می‌کند */ } }
            const res = await api.post('/ai/assistant', { text, current: collect() || undefined, history });
            draft = res.draft; missing = res.missing || [];
            history.push({ role: 'user', content: text });
            history.push({ role: 'assistant', content: JSON.stringify(draft) });
            if (history.length > 10) history = history.slice(-10);
            if (res.note) addMsg('assistant', res.note);
            else if (draft.kind === 'unknown') addMsg('assistant', 'متوجه نشدم؛ لطفاً دقیق‌تر بنویس.');
            else addMsg('assistant', missing.length ? 'پیش‌نویس ساخته شد؛ موارد قرمز را کامل کن.' : 'پیش‌نویس آماده است؛ بررسی کن و «ثبت» را بزن.');
            renderDraft();
        } catch (err) {
            addMsg('assistant', (err && err.message) || 'خطا در ارتباط با دستیار.');
        } finally { busy = false; $('aiSend').disabled = false; $('aiSend').textContent = 'ارسال'; }
    }

    const miss = f => missing.includes(f) ? ' style="outline:2px solid #c0392b;"' : '';

    function renderDraft() {
        const box = $('aiDraft');
        if (!draft || draft.kind === 'unknown') { box.hidden = true; box.innerHTML = ''; return; }
        const k = draft.kind;
        const dateVal = draft.occurred_at ? formatJalali(draft.occurred_at).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)) : '';
        const common = html`
            <label>از کجا (فروشنده)</label>
            <input type="text" data-f="vendor" maxlength="150" value="${draft.vendor || ''}"${raw(miss('vendor'))}>
            <label>شماره فاکتور</label>
            <input type="text" data-f="invoice_number" maxlength="60" dir="ltr" value="${draft.invoice_number || ''}" ${draft.no_invoice ? raw('disabled') : ''}${raw(miss('invoice_number'))}>
            <label class="pr-check"><input type="checkbox" data-f="no_invoice" ${draft.no_invoice ? raw('checked') : ''}> بدون فاکتور</label>`;

        let body;
        if (k === 'inventory') {
            const itemOpts = items.map(i => html`<option value="${i.id}" ${draft.item_id === i.id ? raw('selected') : ''}>${i.name} (${i.unit})</option>`);
            const typeOpts = Object.entries(INV_TYPES).map(([v, l]) => html`<option value="${v}" ${draft.inv_type === v ? raw('selected') : ''}>${l}</option>`);
            const it = items.find(i => i.id === draft.item_id);
            body = html`
                <label>نوع تراکنش انبار</label><select data-f="inv_type">${typeOpts}</select>
                <label>کالا</label><select data-f="item_id"${raw(miss('item_id'))}><option value="">انتخاب کالا…</option>${itemOpts}</select>
                <label>مقدار <span data-unit>${it ? '(' + it.unit + ')' : ''}</span></label>
                <input type="text" inputmode="decimal" data-f="quantity" dir="ltr" value="${draft.quantity == null ? '' : draft.quantity}"${raw(miss('quantity'))}>
                <div data-purchase>
                    <label>مبلغ کل پرداختی (تومان)</label>
                    <input type="text" inputmode="numeric" data-f="total_price" dir="ltr" value="${draft.total_price == null ? '' : draft.total_price}"${raw(miss('total_price'))}>
                    <div class="cs-hint" data-show="total_price" style="margin:-6px 0 10px; font-weight:700;"></div>
                    <div class="cs-hint" data-show="unit_cost" style="margin:-6px 0 10px;"></div>
                    ${common}
                </div>
                <label>توضیح (اختیاری)</label><input type="text" data-f="note" maxlength="500" value="${draft.note || ''}">`;
        } else {
            body = html`
                <label>دسته‌بندی</label>
                <input type="text" data-f="category_name" maxlength="255" value="${draft.category_name || ''}">
                <label>مبلغ (تومان)</label>
                <input type="text" inputmode="numeric" data-f="amount" dir="ltr" value="${draft.amount == null ? '' : draft.amount}"${raw(miss('amount'))}>
                <div class="cs-hint" data-show="amount" style="margin:-6px 0 10px; font-weight:700;"></div>
                <div data-expense>${common}</div>
                <label>توضیح (اختیاری)</label><input type="text" data-f="description" maxlength="500" value="${draft.description || ''}">
                <label>تاریخ (اختیاری، پیش‌فرض امروز)</label>
                <input type="text" data-f="occurred_at" data-jalali-picker dir="ltr" placeholder="انتخاب تاریخ" value="${dateVal}">`;
        }

        box.innerHTML = html`<div style="border:1px solid var(--ui-border,#d8cdb8); border-radius:12px; padding:12px; margin-bottom:10px; background:var(--ui-surface-2,#f6f1e7);">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
                <b style="font-size:13px;">پیش‌نویس</b>
                <select data-f="kind" style="width:auto; margin:0;">
                    ${Object.entries({ expense: KIND_LABEL.expense, income: KIND_LABEL.income, inventory: KIND_LABEL.inventory }).map(([v, l]) => html`<option value="${v}" ${v === k ? raw('selected') : ''}>${l}</option>`)}
                </select>
            </div>
            <div class="pr-form">${body}</div>
            <div style="display:flex; gap:8px; margin-top:6px;">
                <button type="button" class="ui-btn" id="aiSave">ثبت</button>
                <button type="button" class="ui-btn ui-outline" id="aiDiscard">دور انداختن</button>
            </div>
        </div>`;
        box.hidden = false;
        if (typeof initJalaliPickers === 'function') initJalaliPickers(box);
        wire(box);
    }

    function wire(box) {
        const f = n => box.querySelector(`[data-f="${n}"]`);
        const showNums = () => {
            const a = f('amount'), t = f('total_price'), q = f('quantity');
            const aShow = box.querySelector('[data-show="amount"]');
            if (aShow) { const v = Number(en(a.value)); aShow.textContent = v > 0 ? `${fa(v)} تومان` : ''; }
            const tShow = box.querySelector('[data-show="total_price"]');
            if (tShow) { const v = Number(en(t.value)); tShow.textContent = v > 0 ? `${fa(v)} تومان` : ''; }
            const uShow = box.querySelector('[data-show="unit_cost"]');
            if (uShow) {
                const v = Number(en(t.value)), n = Number(en(q.value));
                const it = items.find(i => String(i.id) === f('item_id').value);
                uShow.textContent = v > 0 && n > 0 ? `قیمت هر واحد: ${fa(Math.round(v / n))} تومان${it ? ' برای هر ' + it.unit : ''}` : '';
            }
        };
        box.addEventListener('input', showNums);
        showNums();

        const nf = f('no_invoice'), inv = f('invoice_number');
        if (nf) nf.addEventListener('change', () => { inv.disabled = nf.checked; if (nf.checked) inv.value = ''; });

        const kindSel = f('kind');
        kindSel.addEventListener('change', () => { draft = Object.assign({}, draft, collect() || {}, { kind: kindSel.value }); missing = []; renderDraft(); });

        const typeSel = f('inv_type');
        if (typeSel) {
            const sync = () => { const p = box.querySelector('[data-purchase]'); if (p) p.hidden = typeSel.value !== 'purchase'; };
            typeSel.addEventListener('change', sync); sync();
        }
        const itemSel = f('item_id');
        if (itemSel) itemSel.addEventListener('change', () => {
            const it = items.find(i => String(i.id) === itemSel.value);
            box.querySelector('[data-unit]').textContent = it ? `(${it.unit})` : '';
            showNums();
        });

        $('aiDiscard').addEventListener('click', () => { draft = null; missing = []; renderDraft(); });
        $('aiSave').addEventListener('click', save);
    }

    async function save() {
        const card = $('aiDraft');
        const g = n => { const el = card.querySelector(`[data-f="${n}"]`); return el ? (el.type === 'checkbox' ? el.checked : el.value.trim()) : ''; };
        const k = g('kind');
        const bad = (msg, field) => { UI.toast(msg, 'err'); const el = card.querySelector(`[data-f="${field}"]`); if (el) el.focus(); return false; };
        const btn = $('aiSave');
        if (btn.disabled) return;

        let url, payload;
        if (k === 'inventory') {
            const type = g('inv_type');
            const item_id = Number(g('item_id')), quantity = Number(en(g('quantity')));
            if (!item_id) return bad('کالا را انتخاب کن.', 'item_id');
            if (!(quantity > 0) && !(type === 'adjustment' && quantity === 0)) return bad('مقدار باید عددی بزرگ‌تر از صفر باشد.', 'quantity');
            payload = { item_id, type, quantity };
            if (type === 'purchase') {
                const total = Number(en(g('total_price'))), vendor = g('vendor'), ref = g('invoice_number'), noInv = g('no_invoice');
                if (!(total > 0)) return bad('مبلغ کل خرید الزامی است.', 'total_price');
                if (!vendor) return bad('نام تامین‌کننده (از کجا) الزامی است.', 'vendor');
                if (!noInv && !ref) return bad('شماره فاکتور را بنویس یا «بدون فاکتور» را تیک بزن.', 'invoice_number');
                payload.unit_cost = Math.round((total / quantity) * 1e6) / 1e6;
                payload.supplier = vendor;
                payload.reference_number = noInv ? 'بدون فاکتور' : digits(ref);
            }
            const note = g('note'); if (note) payload.note = note;
            url = '/inventory-transactions';
        } else {
            const amount = Number(en(g('amount'))), category_name = g('category_name');
            if (!category_name) return bad('دسته‌بندی الزامی است.', 'category_name');
            if (!(amount > 0)) return bad('مبلغ الزامی است.', 'amount');
            payload = { type: k, category_name, amount };
            if (k === 'expense') {
                const vendor = g('vendor'), ref = g('invoice_number'), noInv = g('no_invoice');
                if (!vendor) return bad('«از کجا (فروشنده)» الزامی است.', 'vendor');
                if (!noInv && !ref) return bad('شماره فاکتور را بنویس یا «بدون فاکتور» را تیک بزن.', 'invoice_number');
                payload.vendor = vendor; payload.no_invoice = noInv;
                if (!noInv) payload.invoice_number = digits(ref);
            }
            const description = g('description'); if (description) payload.description = description;
            const d = g('occurred_at');
            if (d) { const iso = jalaliInputToGregorianISO(d); if (!iso) return bad('فرمت تاریخ نامعتبر است.', 'occurred_at'); payload.occurred_at = iso; }
            url = '/financial-transactions';
        }

        btn.disabled = true;
        try {
            await api.post(url, payload);
            UI.toast('ثبت شد.', 'ok');
            addMsg('assistant', k === 'inventory' ? '✓ در انبار ثبت شد.' : '✓ در حسابداری ثبت شد.');
            history = []; draft = null; missing = [];
            renderDraft();
            items = [];   // موجودی عوض شد؛ دفعه‌ی بعد دوباره خوانده شود
        } catch (err) {
            if (err && err.status === 422 && typeof firstError === 'function') UI.toast(firstError(err), 'err');
            else UI.apiError(err);
        } finally { btn.disabled = false; }
    }

    window.loadAiTab = function () { build(); };
})();
