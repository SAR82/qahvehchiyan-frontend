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
                    بنویس چه شده؛ مثلاً «امروز ۲ میلیون شیر از لبنیات صبح خریدم، فاکتور ۱۲۳۴» یا «۱۰ کیلو قهوه خریدم ۳ میلیون». می‌توانی گزارش هم بپرسی: «فروش این ماه چطور بود؟»، «پرفروش‌ترین محصولات هفته‌ی گذشته»، «چی باید سفارش بدم؟»، «کدام مواد گران شده؟»، «فاکتور خرید شیر دیروز را ۴۵۶ کن»، «کاپوچینو ۸۵ هزار اضافه کن»، «دستور تهیه‌ی لاته: ۱۸ گرم قهوه، ۲۰۰ میلی‌لیتر شیر». دستیار تشخیص می‌دهد برای حسابداری است یا انبار و فقط یک <b>پیش‌نویس</b> می‌سازد؛ تا دکمه‌ی «ثبت» را نزنی چیزی ذخیره نمی‌شود.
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

    // پاسخ دستیار: نشانه‌های markdown مرتب می‌شوند (فقط با textContent، بدون HTML)
    function fill(el, text) {
        const clean = String(text)
            .replace(/^[ \t]*#{1,6}[ \t]*(.+)$/gm, '**$1**')
            .replace(/^([ \t]*)[-*][ \t]+/gm, '$1• ')
            .replace(/\*\*\*\*/g, '**')
            .replace(/\n{3,}/g, '\n\n');
        clean.split(/\*\*([^*\n]+)\*\*/).forEach((part, i) => {
            const node = document.createElement(i % 2 ? 'b' : 'span');
            node.textContent = part;
            el.appendChild(node);
        });
    }

    function addMsg(role, text) {
        const box = $('aiMsgs');
        const mine = role === 'user';
        const el = document.createElement('div');
        el.style.cssText = `align-self:${mine ? 'flex-start' : 'flex-end'}; max-width:88%; padding:8px 12px; border-radius:12px; font-size:13px; line-height:1.8; white-space:pre-wrap; ` +
            (mine ? 'background:var(--ui-surface-2,#f1ead9);' : 'background:#fff; border:1px solid var(--ui-border,#d8cdb8);');
        if (mine) el.textContent = text;
        else fill(el, text);
        box.appendChild(el);
        box.scrollTop = box.scrollHeight;
    }

    // کارت تأیید: محصول، دستور تهیه، کد تخفیف
    function addActionCard(a) {
        const el = document.createElement('div');
        el.style.cssText = 'align-self:stretch; flex-shrink:0; padding:10px 12px; border-radius:12px; border:1px solid var(--ui-border,#d8cdb8); background:#fff; font-size:13px; line-height:1.9;';
        const num = v => Number(String(v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[,٬\s]/g, '').replace('٫', '.'));
        const val = f => el.querySelector(`[data-f="${f}"]`).value.trim();
        let body, title;

        if (a.type === 'product') {
            const cur = a.current;
            const price = a.price != null ? a.price : (cur ? cur.price : '');
            const catId = a.category_id || (cur && cur.category_id);
            title = cur ? `ویرایش محصول «${cur.name}»` : 'محصول جدید';
            body = html`<div class="pr-form">
                <label>نام</label><input type="text" data-f="name" maxlength="255" value="${a.name || (cur && cur.name) || ''}">
                <label>قیمت (تومان)${cur ? ` — فعلی: ${Number(cur.price).toLocaleString()}` : ''}</label><input type="text" data-money data-f="price" dir="ltr" value="${price == null ? '' : price}">
                <label>دسته</label><select data-f="category_id"><option value="">بدون دسته</option>${a.categories.map(c => html`<option value="${c.id}" ${c.id === catId ? raw('selected') : ''}>${c.name}</option>`)}</select></div>`;
        } else if (a.type === 'recipe') {
            title = `دستور تهیه‌ی «${a.product_name}» (برای یک عدد)`;
            body = html`${a.ingredients.map(i => html`<div data-row="${i.item_id}" style="display:flex; gap:6px; align-items:center; margin-bottom:4px;">
                    <span style="flex:1; min-width:0;">${i.name}${i.old_quantity != null ? ` (فعلی: ${i.old_quantity})` : ''}</span>
                    <input type="text" inputmode="decimal" dir="ltr" style="width:80px;" data-qty value="${i.quantity == null ? '' : i.quantity}">
                    <span style="width:50px;">${i.unit}</span>
                    <button type="button" class="ui-btn ui-outline ui-sm" data-rm aria-label="حذف ردیف">×</button></div>`)}
                ${a.unknown.length ? html`<p class="cs-hint">در انبار نیست و ثبت نمی‌شود: ${a.unknown.join('، ')}</p>` : ''}
                ${a.kept.length ? html`<p class="cs-hint">مواد قبلی که دست‌نخورده می‌مانند: ${a.kept.join('، ')}</p>` : ''}`;
        } else {
            title = 'کد تخفیف جدید';
            body = html`<div class="pr-form">
                <label>کد</label><input type="text" data-f="code" maxlength="50" dir="ltr" value="${a.code || ''}">
                <label>درصد</label><input type="text" inputmode="decimal" data-f="percentage" dir="ltr" value="${a.percentage == null ? '' : a.percentage}"></div>`;
        }

        el.innerHTML = html`<div><b>${title}</b></div>${body}
            <div style="display:flex; gap:8px; margin-top:8px;">
                <button type="button" class="ui-btn ui-sm" data-ok>تأیید و ثبت</button>
                <button type="button" class="ui-btn ui-outline ui-sm" data-no>انصراف</button></div>`;
        const done = text => { el.querySelectorAll('button, input, select').forEach(x => { if (x.tagName === 'BUTTON') x.remove(); else x.disabled = true; }); addMsg('assistant', text); };

        el.addEventListener('click', async ev => {
            if (ev.target.closest('[data-rm]')) return ev.target.closest('[data-row]').remove();
            if (ev.target.closest('[data-no]')) return done('چیزی ثبت نشد.');
            const ok = ev.target.closest('[data-ok]');
            if (!ok || ok.disabled) return;
            let run;
            if (a.type === 'product') {
                const name = val('name'), priceTxt = val('price'), price = num(priceTxt);
                if (!name || priceTxt === '' || !(price >= 0)) return UI.toast('نام و قیمت الزامی است.', 'err');
                const category_id = val('category_id') ? Number(val('category_id')) : null;
                run = () => a.product_id
                    ? api.put(`/products/${a.product_id}`, { name, price, category_id })
                    : api.post('/products', { name, price, category_id, product_type: a.product_type });
            } else if (a.type === 'recipe') {
                const rows = [...el.querySelectorAll('[data-row]')].map(r => ({ ingredient_id: Number(r.dataset.row), quantity_required: num(r.querySelector('[data-qty]').value) }));
                if (!rows.length || rows.some(r => !(r.quantity_required >= 0.001))) return UI.toast('مقدار همه‌ی مواد را وارد کنید.', 'err');
                run = async () => { for (const r of rows) await api.post(`/products/${a.product_id}/ingredients`, r); };
            } else {
                const code = val('code'), percentage = num(val('percentage'));
                if (!code || !(percentage > 0 && percentage <= 100)) return UI.toast('کد و درصد (۱ تا ۱۰۰) الزامی است.', 'err');
                run = () => api.post('/discount-codes', { code, percentage });
            }
            ok.disabled = true;
            try { await run(); done('✓ ثبت شد.'); }
            catch (err) { ok.disabled = false; addMsg('assistant', (err && err.message) || 'ثبت نشد.'); }
        });
        $('aiMsgs').appendChild(el);
        if (typeof initMoneyInputs === 'function') initMoneyInputs(el);
        $('aiMsgs').scrollTop = $('aiMsgs').scrollHeight;
    }

    // تأیید تغییر فروشنده/شماره فاکتور (تنها ویرایشی که دستیار پیشنهاد می‌دهد)
    function addEditCard(e) {
        const c = e.current;
        const inv = e.record === 'inventory';
        const payload = {};
        const lines = [];
        const vendorKey = inv ? 'supplier' : 'vendor';
        const invoiceKey = inv ? 'reference_number' : 'invoice_number';
        if (e.vendor) { payload[vendorKey] = e.vendor; lines.push(`فروشنده: ${(inv ? c.supplier : c.vendor) || '—'} ← ${e.vendor}`); }
        if (e.no_invoice) {
            if (inv) payload[invoiceKey] = 'بدون فاکتور'; else payload.no_invoice = true;
            lines.push(`شماره فاکتور: ${c.invoice_number || '—'} ← بدون فاکتور`);
        } else if (e.invoice_number) {
            payload[invoiceKey] = e.invoice_number;
            if (!inv) payload.no_invoice = false;
            lines.push(`شماره فاکتور: ${c.invoice_number || '—'} ← ${e.invoice_number}`);
        }
        const what = inv ? `${c.item} (${c.date})` : `${c.category} ${Number(c.amount).toLocaleString()} تومان (${c.date})`;
        const el = document.createElement('div');
        el.style.cssText = 'align-self:flex-end; max-width:88%; padding:10px 12px; border-radius:12px; border:1px solid var(--ui-border,#d8cdb8); background:#fff; font-size:13px; line-height:1.9;';
        el.innerHTML = html`<div><b>ویرایش ${what}</b></div>${lines.map(l => html`<div>${l}</div>`)}
            <div style="display:flex; gap:8px; margin-top:8px;">
                <button type="button" class="ui-btn ui-sm" data-ok>تأیید تغییر</button>
                <button type="button" class="ui-btn ui-outline ui-sm" data-no>انصراف</button></div>`;
        const done = text => { el.querySelectorAll('button').forEach(b => b.remove()); addMsg('assistant', text); };
        el.querySelector('[data-no]').addEventListener('click', () => done('تغییری اعمال نشد.'));
        el.querySelector('[data-ok]').addEventListener('click', async ev => {
            ev.target.disabled = true;
            try {
                await api.put(`/${inv ? 'inventory' : 'financial'}-transactions/${e.id}`, payload);
                done('✓ تغییر ذخیره شد.');
            } catch (err) { ev.target.disabled = false; addMsg('assistant', (err && err.message) || 'ذخیره نشد.'); }
        });
        $('aiMsgs').appendChild(el);
        $('aiMsgs').scrollTop = $('aiMsgs').scrollHeight;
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
        ['amount', 'quantity', 'total_price', 'item_id'].forEach(f => { const v = g(f); if (v && v !== 'new') out[f] = Number(en(v)); });
        if (g('item_id') === 'new') {
            out.new_item = { name: g('new_item_name'), unit: g('new_item_unit'), threshold: g('new_item_threshold') };
            out.new_item_name = out.new_item.name; out.new_item_unit = out.new_item.unit;
        }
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
            history.push({ role: 'user', content: text });
            if (res.action) {
                history.push({ role: 'assistant', content: 'پیش‌نویس: ' + JSON.stringify(Object.assign({}, res.action, { categories: undefined })).slice(0, 1500) });
                if (history.length > 10) history = history.slice(-10);
                addActionCard(res.action);
                return;
            }
            if (res.edit) {
                history.push({ role: 'assistant', content: 'پیشنهاد ویرایش: ' + JSON.stringify({ record: res.edit.record, id: res.edit.id }) });
                if (history.length > 10) history = history.slice(-10);
                addEditCard(res.edit);
                return;
            }
            if (res.reply) {
                // پاسخ متنی (گزارش/تحلیل)؛ پیش‌نویس باز فعلی دست‌نخورده می‌ماند
                history.push({ role: 'assistant', content: res.reply.slice(0, 2000) });
                if (history.length > 10) history = history.slice(-10);
                addMsg('assistant', res.reply);
                return;
            }
            draft = res.draft; missing = res.missing || [];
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
                <label>کالا</label><select data-f="item_id"${raw(miss('item_id'))}><option value="">انتخاب کالا…</option><option value="new" ${draft.new_item && !draft.item_id ? raw('selected') : ''}>➕ کالای جدید</option>${itemOpts}</select>
                <div data-newitem hidden>
                    <label>نام کالای جدید</label><input type="text" data-f="new_item_name" maxlength="255" value="${(draft.new_item && draft.new_item.name) || ''}">
                    <label>واحد</label><input type="text" data-f="new_item_unit" maxlength="50" placeholder="گرم، عدد، میلی‌لیتر" value="${(draft.new_item && draft.new_item.unit) || ''}"${raw(miss('new_item_unit'))}>
                    <label>آستانه‌ی هشدار کمبود</label><input type="text" inputmode="decimal" data-f="new_item_threshold" dir="ltr" value="${(draft.new_item && draft.new_item.threshold) || 0}">
                </div>
                <label>مقدار <span data-unit>${it ? '(' + it.unit + ')' : ''}</span></label>
                <input type="text" inputmode="decimal" data-f="quantity" dir="ltr" value="${draft.quantity == null ? '' : draft.quantity}"${raw(miss('quantity'))}>
                <div data-purchase>
                    <label>مبلغ کل پرداختی (تومان)</label>
                    <input type="text" data-money data-f="total_price" dir="ltr" value="${draft.total_price == null ? '' : draft.total_price}"${raw(miss('total_price'))}>
                    <div class="cs-hint" data-show="unit_cost" style="margin:-6px 0 10px;"></div>
                    ${common}
                </div>
                <label>توضیح (اختیاری)</label><input type="text" data-f="note" maxlength="500" value="${draft.note || ''}">`;
        } else {
            body = html`
                <label>دسته‌بندی</label>
                <input type="text" data-f="category_name" maxlength="255" value="${draft.category_name || ''}">
                <label>مبلغ (تومان)</label>
                <input type="text" data-money data-f="amount" dir="ltr" value="${draft.amount == null ? '' : draft.amount}"${raw(miss('amount'))}>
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
            const t = f('total_price'), q = f('quantity');
            const uShow = box.querySelector('[data-show="unit_cost"]');
            if (uShow && t && q) {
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
        if (itemSel) {
            const sync = () => {
                const isNew = itemSel.value === 'new';
                box.querySelector('[data-newitem]').hidden = !isNew;
                const it = items.find(i => String(i.id) === itemSel.value);
                const unit = isNew ? f('new_item_unit').value.trim() : (it ? it.unit : '');
                box.querySelector('[data-unit]').textContent = unit ? `(${unit})` : '';
                showNums();
            };
            itemSel.addEventListener('change', sync);
            f('new_item_unit').addEventListener('input', sync);
            sync();
        }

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

        let url, payload, newItem = null;
        if (k === 'inventory') {
            const type = g('inv_type');
            const isNew = g('item_id') === 'new';
            let item_id = isNew ? 0 : Number(g('item_id'));
            const quantity = Number(en(g('quantity')));
            if (!isNew && !item_id) return bad('کالا را انتخاب کن.', 'item_id');
            if (isNew) {
                const name = g('new_item_name'), unit = g('new_item_unit'), thr = Number(en(g('new_item_threshold') || '0'));
                if (!name) return bad('نام کالای جدید الزامی است.', 'new_item_name');
                if (!unit) return bad('واحد کالای جدید الزامی است.', 'new_item_unit');
                if (!(thr >= 0)) return bad('آستانه‌ی هشدار نامعتبر است.', 'new_item_threshold');
                newItem = { name, unit, low_stock_threshold: thr };
            }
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
            if (newItem) {
                const created = await api.post('/inventory-items', newItem);
                payload.item_id = created.id;
                // اگر ثبت خرید خطا داد، تلاش دوباره کالای تکراری نسازد
                items.push(created);
                const sel = card.querySelector('[data-f="item_id"]');
                sel.add(new Option(`${created.name} (${created.unit})`, created.id));
                sel.value = String(created.id);
                draft.item_id = created.id; draft.new_item = null;
                card.querySelector('[data-newitem]').hidden = true;
            }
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
