/*
 * ویرایش تراکنش‌ها.
 * دکمه‌ها: [data-fin-edit="id" data-src="manual|inventory_transaction" data-sid="..."] و [data-inv-edit="id"]
 * مالک و مدیر همه‌ی فیلدها را ویرایش می‌کنند (مسیرهای سرور فقط برای این دو باز است).
 */
(function () {
    const INV_TYPES = { purchase: 'خرید', return: 'برگشت به انبار', adjustment: 'تنظیم موجودی', waste: 'ضایعات', damage: 'خرابی', manual_out: 'خروج دستی' };
    const canFullEdit = () => ['owner', 'manager'].includes((getUser() || {}).role);
    const enNum = v => String(v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[,٬\s]/g, '').replace('٫', '.');
    const jalaliVal = iso => iso ? formatJalali(iso).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)) : '';
    const money = (name, v) => html`<input type="text" data-money data-f="${name}" dir="ltr" inputmode="decimal" value="${v == null ? '' : Number(v)}">`;

    function refresh() {
        if (typeof loadFinanceTransactions === 'function' && document.getElementById('tab-finance')?.style.display !== 'none') loadFinanceTransactions();
        if (typeof loadInventory === 'function' && document.getElementById('tab-inventory')?.style.display !== 'none') loadInventory();
    }

    function openForm(title, content, onSave) {
        let busy = false;
        const dlg = UI.dialog({
            title, content,
            actions: [{ label: 'ذخیره‌ی تغییرات', close: false, onClick: async close => {
                if (busy) return false;
                busy = true;
                try {
                    const res = await onSave(f => { const el = dlg.body.querySelector(`[data-f="${f}"]`); return el ? el.value.trim() : ''; }, dlg.body);
                    if (res !== false) {
                        UI.toast('تغییرات ذخیره شد.', 'ok');
                        if (res && res.warning) UI.toast(res.warning, 'err');
                        close(true);
                        refresh();
                    }
                } catch (err) {
                    if (err && err.status === 422) UI.toast(err.message, 'err'); else UI.apiError(err);
                } finally { busy = false; }
                return false;
            } }, { label: 'انصراف', variant: 'outline' }],
        });
        if (typeof initJalaliPickers === 'function') initJalaliPickers(dlg.body);
        if (typeof initMoneyInputs === 'function') initMoneyInputs(dlg.body);
        return dlg;
    }

    async function editFinancial(id) {
        let d;
        try { d = await api.get(`/financial-transactions/${id}/details`); } catch (err) { return UI.apiError(err); }
        const full = canFullEdit();
        const vendorFields = html`<div data-vendor>
            <label>از کجا (فروشنده)</label><input type="text" data-f="vendor" maxlength="150" value="${d.vendor || ''}">
            <label>شماره فاکتور</label><input type="text" data-f="invoice_number" maxlength="60" dir="ltr" value="${d.invoice_number || ''}">
            <label class="pr-check"><input type="checkbox" data-f="no_invoice" ${d.no_invoice ? raw('checked') : ''}> بدون فاکتور</label></div>`;
        if (!full && d.type !== 'expense') return UI.toast('ویرایش درآمد برای شما مجاز نیست.', 'err');
        const date = jalaliVal(d.occurred_at);
        const content = html`<div class="pr-form">
            ${full ? html`
                <label>نوع</label><select data-f="type">
                    <option value="expense" ${d.type === 'expense' ? raw('selected') : ''}>هزینه</option>
                    <option value="income" ${d.type === 'income' ? raw('selected') : ''}>درآمد</option></select>
                <label>دسته‌بندی</label><input type="text" data-f="category_name" maxlength="255" value="${d.category}">
                <label>مبلغ (تومان)</label>${money('amount', d.amount)}
                <label>توضیح</label><input type="text" data-f="description" maxlength="500" value="${d.description || ''}">
                <label>تاریخ</label><input type="text" data-f="date" data-jalali-picker dir="ltr" value="${date}">` : html`<p class="cs-hint">${d.category} — ${Number(d.amount).toLocaleString()} تومان</p>`}
            ${vendorFields}</div>`;
        const dlg = openForm('ویرایش تراکنش', content, async (g, body) => {
            const type = full ? g('type') : d.type;
            const payload = {};
            if (type === 'expense') {
                payload.vendor = g('vendor') || null;
                payload.no_invoice = body.querySelector('[data-f="no_invoice"]').checked;
                payload.invoice_number = payload.no_invoice ? null : (g('invoice_number') || null);
            }
            if (full) {
                const amount = Number(enNum(g('amount')));
                if (!g('category_name') || !(amount > 0)) { UI.toast('دسته‌بندی و مبلغ الزامی است.', 'err'); return false; }
                Object.assign(payload, { type, category_name: g('category_name'), amount, description: g('description') || null });
                if (g('date') && g('date') !== date) {
                    const iso = jalaliInputToGregorianISO(g('date'));
                    if (!iso) { UI.toast('فرمت تاریخ نامعتبر است.', 'err'); return false; }
                    payload.occurred_at = iso;
                }
            }
            return api.put(`/financial-transactions/${id}`, payload);
        });
        const typeSel = dlg.body.querySelector('[data-f="type"]');
        const sync = () => { dlg.body.querySelector('[data-vendor]').hidden = (typeSel ? typeSel.value : d.type) !== 'expense'; };
        if (typeSel) typeSel.addEventListener('change', sync);
        sync();
    }

    async function editInventory(id) {
        let t, items = [];
        try {
            t = await api.get(`/inventory-transactions/${id}`);
            if (canFullEdit()) items = await api.get('/inventory-items');
        } catch (err) { return UI.apiError(err); }
        if (t.reference_order_id || t.type === 'sale_deduction') return UI.toast('تراکنش‌های ناشی از سفارش قابل ویرایش نیستند.', 'err');
        const full = canFullEdit();
        const q0 = Number(t.quantity);
        const shownQty = t.type === 'adjustment' ? q0 : Math.abs(q0);
        const shownTotal = t.unit_cost == null ? '' : Math.round(Math.abs(q0) * Number(t.unit_cost) * 100) / 100;
        const content = html`<div class="pr-form">
            ${full ? html`
                <label>کالا</label><select data-f="item_id">${items.map(i => html`<option value="${i.id}" ${i.id === t.item_id ? raw('selected') : ''}>${i.name} (${i.unit})</option>`)}</select>
                <label>نوع</label><select data-f="type">${Object.entries(INV_TYPES).map(([v, l]) => html`<option value="${v}" ${t.type === v ? raw('selected') : ''}>${l}</option>`)}</select>
                <label>مقدار (برای تنظیم موجودی: میزان تغییر، + یا −)</label><input type="text" data-f="quantity" dir="ltr" inputmode="decimal" value="${shownQty}">
                <label>قیمت کل (تومان)</label>${money('total_cost', shownTotal === '' ? null : shownTotal)}`
            : html`<p class="cs-hint">${t.item.name} — ${INV_TYPES[t.type] || t.type} ${Math.abs(q0)} ${t.item.unit}</p>`}
            <label>تأمین‌کننده</label><input type="text" data-f="supplier" maxlength="255" value="${t.supplier || ''}">
            <label>شماره فاکتور</label><input type="text" data-f="reference_number" maxlength="255" value="${t.reference_number || ''}">
            ${full ? html`<label>توضیح</label><input type="text" data-f="note" maxlength="500" value="${t.note || ''}">` : ''}
        </div>`;
        openForm('ویرایش تراکنش انبار', content, async g => {
            const payload = { supplier: g('supplier') || null, reference_number: g('reference_number') || null };
            if (full) {
                const qty = Number(enNum(g('quantity')));
                const total = g('total_cost') === '' ? null : Number(enNum(g('total_cost')));
                if (!qty || Number.isNaN(total)) { UI.toast('مقدار و قیمت را درست وارد کنید.', 'err'); return false; }
                Object.assign(payload, { item_id: Number(g('item_id')), type: g('type'), quantity: qty, note: g('note') || null });
                // قیمت واحد از قیمت کل حساب می‌شود؛ اگر مقدار و قیمت کل عوض نشده، دست نمی‌خورد (خطای گرد کردن)
                if (total !== (shownTotal === '' ? null : shownTotal) || Math.abs(qty) !== Math.abs(q0)) {
                    payload.unit_cost = total === null ? null : Number((total / Math.abs(qty)).toFixed(6));
                }
            }
            return api.put(`/inventory-transactions/${id}`, payload);
        });
    }

    document.addEventListener('click', e => {
        const f = e.target.closest('[data-fin-edit]');
        if (f) return f.dataset.src === 'inventory_transaction' ? editInventory(f.dataset.sid) : editFinancial(f.dataset.finEdit);
        const i = e.target.closest('[data-inv-edit]');
        if (i) editInventory(i.dataset.invEdit);
    });
})();
