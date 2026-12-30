(() => {
  'use strict';

  const ENDPOINT = 'https://nygjkojgvbdhemvfsqug.supabase.co/functions/v1/public-cart-checkout';
  const CEP_ENDPOINT = 'https://nygjkojgvbdhemvfsqug.supabase.co/functions/v1/public-cep-lookup';
  const WHATSAPP_NUMBER = '5512983216069';
  const CHECKOUT_ATTEMPT_KEY = 'center-cupulas-checkout-attempt-v1';
  const cart = window.CenterCupulasCart;

  const itemsHost = document.querySelector('[data-cart-items]');
  const emptyState = document.querySelector('[data-cart-empty]');
  const summary = document.querySelector('[data-cart-summary]');
  const assurance = document.querySelector('[data-cart-assurance]');
  const subtotalEl = document.querySelector('[data-cart-subtotal]');
  const discountRow = document.querySelector('[data-cart-discount-row]');
  const discountEl = document.querySelector('[data-cart-discount]');
  const progressEl = document.querySelector('[data-cart-progress]');
  const totalEl = document.querySelector('[data-cart-total]');
  const freightRow = document.querySelector('[data-cart-freight-row]');
  const freightEl = document.querySelector('[data-cart-freight]');
  const grandTotalEl = document.querySelector('[data-cart-grand-total]');
  const checkoutForm = document.querySelector('[data-checkout-form]');
  const checkoutButton = document.querySelector('[data-checkout-submit]');
  const statusBox = document.querySelector('[data-checkout-status]');
  // A confirmation is more important than the checkout form: show it before the fields.
  if (statusBox && checkoutForm) checkoutForm.closest('.checkout-card')?.before(statusBox);
  const flowNote = document.querySelector('[data-checkout-flow-note]');
  const freightNote = document.querySelector('[data-cart-freight-note]');
  const grandTotalLabel = document.querySelector('[data-cart-grand-label]');
  const heroDescription = document.querySelector('[data-cart-hero-description]');
  const packagingSummary = document.querySelector('[data-packaging-summary]');
  const packagingBody = document.querySelector('[data-packaging-body]');
  const cepInput = checkoutForm?.querySelector('[name="cep"]');
  const streetInput = checkoutForm?.querySelector('[name="street"]');
  const neighborhoodInput = checkoutForm?.querySelector('[name="neighborhood"]');
  const cityInput = checkoutForm?.querySelector('[name="city"]');
  const stateInput = checkoutForm?.querySelector('[name="state"]');
  const cepStatus = checkoutForm?.querySelector('[data-cep-status]');
  const shippingBox = checkoutForm?.querySelector('[data-shipping-box]');
  const shippingOptionsHost = checkoutForm?.querySelector('[data-shipping-options]');
  const shippingProvider = checkoutForm?.querySelector('[data-shipping-provider]');
  const fulfillmentPicker = checkoutForm?.querySelector('[data-fulfillment-picker]');
  const deliveryAddress = checkoutForm?.querySelector('[data-delivery-address]');
  let preview = null;
  let timer = 0;
  let requestSeq = 0;
  let freightRequestSeq = 0;
  let freightOptions = [];
  let selectedShipping = null;
  let freightProviderConfigured = false;
  let checkoutProEnabled = false;
  let pickupEnabled = false;
  let pickupSelected = false;
  let previewLoading = false;
  let isSubmitting = false;
  let cepLookupSeq = 0;
  let lastKnownCep = '';
  let addressRequest = null;
  let shippingRequest = null;
  const retryAddress = document.querySelector('[data-retry-address]');
  const retryDelivery = document.querySelector('[data-retry-delivery]');
  let autoFilledAddress = {};

  const money = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));

  const escapeHtml = (value) => String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  const formatLabel = (item) => item.format_label || ({
    conica: 'Cônica / Empire',
    drum: 'Drum / Cilíndrica',
    bell: 'Bell / Sino',
    oval: 'Oval',
    'piramidal-quadrada': 'Piramidal quadrada',
    cubo: 'Box reto / Quadrada'
  }[item.format] || item.format);


  const isPromoKitInCart = () => cart.read().some(item => item.kind === 'promo_kit');

  const apiItems = () => cart.read().map((item) => ({
    id: item.id,
    format: item.format,
    format_label: item.format_label,
    material: item.material,
    color: item.color,
    top: Number(item.top),
    bottom: Number(item.bottom),
    height: Number(item.height),
    quantity: Number(item.quantity || 1),
    kind: item.kind === 'promo_kit' ? 'promo_kit' : null,
    reference: item.reference || null,
    observations: item.observations || ''
  }));

  const setStatus = (type, html) => {
    if (!statusBox) return;
    statusBox.className = 'checkout-status checkout-status--' + type;
    statusBox.innerHTML = html;
    statusBox.setAttribute('role', type === 'error' ? 'alert' : 'status');
    statusBox.hidden = false;
  };

  const shoppingLinks = document.querySelector('[data-continue-shopping]');
  const itemNotice = document.querySelector('[data-item-notice]');
  const noticeText = itemNotice?.querySelector('span');
  const undo = itemNotice?.querySelector('button');
  const retryPreview = document.querySelector('[data-retry-preview]');
  let previousRemoval = null;
  const notifyCart = (message, removal = null) => {
    previousRemoval = removal;
    if (!itemNotice || !noticeText || !undo) return;
    noticeText.textContent = message;
    undo.hidden = !removal;
    itemNotice.hidden = !message;
  };
  undo?.addEventListener('click', () => {
    const snapshot = previousRemoval;
    if (!snapshot || isSubmitting) return;
    if (JSON.stringify(cart.read()) !== snapshot.remaining) {
      notifyCart('O carrinho mudou. Confira os itens antes de continuar.');
      return;
    }
    try { cart.write(snapshot.original); }
    catch (error) { notifyCart(cart.errorMessage(error)); return; }
    itemsHost.querySelectorAll('[data-cart-qty]')[snapshot.index]?.focus();
    notifyCart('Item restaurado.');
  });

  let renderedItems = '';
  const renderItems = () => {
    const items = cart.read();
    renderedItems = JSON.stringify(items);
    const empty = items.length === 0;
    if (emptyState) emptyState.hidden = !empty;
    if (summary) summary.hidden = empty;
    if (shoppingLinks) shoppingLinks.hidden = empty;
    if (retryPreview) retryPreview.hidden = true;
    if (assurance) assurance.hidden = empty;
    if (checkoutForm) checkoutForm.closest('.checkout-card').hidden = empty;
    if (!itemsHost) return;

    itemsHost.innerHTML = items.map((item, index) => {
      const snapshot = item.quote_snapshot;
      const isKit = item.kind === 'promo_kit';
      const kitCount = Math.max(1,Math.floor(Number(item.quantity||2)/2));
      const kitPrice = ['linho','juta'].includes(String(item.material||'').toLowerCase()) ? 120 : 99.90;
      const rough = isKit ? money(kitPrice*kitCount) : snapshot?.unit_price
        ? money(snapshot.unit_price) + ' / un.' : 'Preço será recalculado';
      // Pictures are only visual references; quote/payment data remains server-calculated.
      const safeImage = /^assets\/catalogo\/variants\/[a-z0-9-]+\.webp$/.test(String(item.preview_image || ''))
        ? item.preview_image : '';
      return '<article class="cart-item" data-cart-id="' + escapeHtml(item.id) + '">' +
        '<div class="cart-item__main">' +
          (safeImage ? '<div class="cart-item__visual"><img src="' + escapeHtml(safeImage) + '" width="112" height="112" loading="lazy" decoding="async" alt="Referência visual da configuração escolhida"><small>Referência visual</small></div>' : '') +
          '<div class="cart-item__details">' +
            '<span class="cart-item__eyebrow">' + (isKit ? 'KIT PROMOCIONAL · 2 CÚPULAS CÔNICAS' : escapeHtml(formatLabel(item))) + '</span>' +
            '<h3>' + escapeHtml(item.top + ' × ' + item.bottom + ' × ' + item.height + ' cm') + '</h3>' +
            '<p>' + escapeHtml(item.material + (item.color ? ' · ' + item.color : '')) + '</p>' +
            (isKit ? '<small>Cada kit contém 2 cúpulas · ' + money(kitPrice) + ' por kit</small>' : item.reference ? '<small>REF. ' + escapeHtml(item.reference) + '</small>' : '') +
          '</div>' +
        '</div>' +
        '<div class="cart-item__controls">' +
          '<label for="cart-qty-' + index + '">' + (isKit ? 'Quantidade de kits' : 'Quantidade') + '</label>' +
          '<div class="cart-stepper">' +
            '<button type="button" data-decrease aria-label="Diminuir quantidade do item ' + (index+1) + '"' +
            ((isKit ? kitCount : item.quantity) <= 1 ? ' disabled' : '') + '>−</button>' +
            '<input id="cart-qty-' + index + '" type="number" inputmode="numeric" min="1" max="' + (isKit ? '250' : '500') +
            '" step="1" value="' + (isKit ? kitCount : Number(item.quantity || 1)) + '" data-cart-qty>' +
            '<button type="button" data-increase aria-label="Aumentar quantidade do item ' + (index+1) + '"' +
            (Number(item.quantity) >= 500 ? ' disabled' : '') + '>+</button>' +
          '</div>' +
          '<strong data-cart-line>' + rough + '</strong>' +
          '<button type="button" class="cart-remove" data-cart-remove aria-label="Remover item ' + (index+1) + '">Remover</button>' +
        '</div>' +
      '</article>';
    }).join('');

    itemsHost.querySelectorAll('[data-cart-id]').forEach((row) => {
      const id = row.dataset.cartId;
      const input = row.querySelector('[data-cart-qty]');
      const changeQuantity = (count, selector) => {
        if (isSubmitting) { input.value = input.defaultValue; return; }
        const max = Number(input.max);
        if (!Number.isInteger(count) || count < 1 || count > max) {
          input.value = input.defaultValue;
          notifyCart('Use uma quantidade inteira de 1 a ' + max + '. Mantivemos a quantidade anterior.');
          return;
        }
        if (count === Number(input.defaultValue)) return;
        try { cart.setQuantity(id, count); }
        catch (error) { input.value=input.defaultValue; notifyCart(cart.errorMessage(error)); return; }
        if (!selector) return;
        const updated = [...itemsHost.querySelectorAll('[data-cart-id]')].find(el=>el.dataset.cartId===id);
        const next = updated?.querySelector(selector);
        (next?.disabled ? updated.querySelector('[data-cart-qty]') : next)?.focus({preventScroll:true});
      };
      input.addEventListener('change', () => changeQuantity(Number(input.value)));
      input.addEventListener('keydown', event => {
        if(event.key==='Enter'){
          event.preventDefault();
          changeQuantity(Number(input.value),'[data-cart-qty]');
        }
      });
      for(const [selector,delta] of [['[data-decrease]',-1],['[data-increase]',1]]){
        row.querySelector(selector).addEventListener('click',()=>changeQuantity(Number(input.value)+delta,selector));
      }
      row.querySelector('[data-cart-remove]')?.addEventListener('click', () => {
        if (isSubmitting) return;
        const original=cart.read();
        const index=original.findIndex(item=>item.id===id);
        if(index<0)return;
        const item=original[index];
        try { cart.remove(id); }
        catch (error) { notifyCart(cart.errorMessage(error)); return; }
        notifyCart((item.kind==='promo_kit'?'Kit removido':'Item removido')+' · '+
          [item.top,item.bottom,item.height].join(' × ')+' cm', {
            original,index,remaining:JSON.stringify(cart.read())
          });
        undo?.focus();
      });
    });
  };

  const updateGrandTotal = () => {
    const hasFreight = selectedShipping && Number.isFinite(Number(selectedShipping.price));
    const productTotal = Number(preview?.product_total);
    const freight = hasFreight ? Number(selectedShipping.price) : 0;
    if (freightEl) freightEl.textContent = pickupSelected ? 'Retirada grátis' : hasFreight ? money(freight) : 'A calcular';
    if (grandTotalLabel) grandTotalLabel.textContent = pickupSelected ? 'Total para retirada' : hasFreight ? 'Total com entrega' : 'Total (entrega a calcular)';
    if (grandTotalEl) grandTotalEl.textContent = !Number.isFinite(productTotal)
      ? 'Calculando…' : hasFreight ? money(productTotal + freight) : money(productTotal) + ' + entrega';
    if (freightNote) {
      freightNote.hidden = Boolean(hasFreight);
      freightNote.textContent = hasFreight
        ? ''
        : !onlyDigits(cepInput?.value).length
          ? 'Digite seu CEP para consultar a entrega.'
          : onlyDigits(cepInput?.value).length !== 8
            ? 'Preencha os 8 dígitos do CEP para calcular a entrega.'
            : 'Selecione uma opção de frete para conferir o total antes de pagar.';
    }
  };

  const updateCheckoutAvailability = () => {
    if (!checkoutButton) return;
    if (isSubmitting || previewLoading || !preview || preview.status !== 'ok') {
      checkoutButton.disabled = true;
      return;
    }
    checkoutButton.disabled = isPromoKitInCart() && !checkoutProEnabled
      ? true
      : checkoutProEnabled
        ? (!selectedShipping || preview?.packaging?.status !== 'estimated')
        : Boolean(freightProviderConfigured && freightOptions.length && !selectedShipping);
  };

  const renderFreightState = (data) => {
    if (pickupSelected || !shippingBox || !shippingOptionsHost) return;
    shippingBox.hidden = false;
    freightOptions = Array.isArray(data?.options) ? data.options : [];
    freightProviderConfigured = data?.status === 'ok' || data?.status === 'no_options';

    if (retryDelivery) retryDelivery.hidden = data?.status === 'ok' && freightOptions.length > 0;
    if (data?.error === 'frenet_not_configured') {
      freightProviderConfigured = false;
      selectedShipping = null;
      if (shippingProvider) shippingProvider.textContent = 'em ativação';
      shippingOptionsHost.innerHTML = '<p class="shipping-note"><strong>Não foi possível calcular o frete automaticamente.</strong> Tente novamente mais tarde.</p>';
      updateGrandTotal();
      updateCheckoutAvailability();
      return;
    }

    if (freightOptions.length && data?.calibration !== false) {
      // Show the mean and range of the REAL Frenet offers for this CEP and the
      // estimated packages. They are references only, never payment options.
      const indicative = data?.indicative_estimate;
      const validEstimate = indicative?.payable === false &&
        Number.isInteger(indicative.count) && indicative.count === freightOptions.length &&
        indicative.count > 0 &&
        [indicative.min_price,indicative.mean_price,indicative.max_price].every(value=>
          typeof value === 'number' && Number.isFinite(value) && value >= 0) &&
        indicative.min_price <= indicative.mean_price &&
        indicative.mean_price <= indicative.max_price;
      freightOptions = [];
      freightProviderConfigured = false;
      selectedShipping = null;
      if (shippingProvider) shippingProvider.textContent = 'Frenet · estimativa';
      shippingOptionsHost.innerHTML = validEstimate
        ? '<div class="shipping-note"><strong>Frete estimado: média ' + money(indicative.mean_price) + '.</strong> ' +
          'Faixa de ' + money(indicative.min_price) + ' a ' + money(indicative.max_price) +
          ' em ' + indicative.count + (indicative.count === 1 ? ' opção' : ' opções') + ' da Frenet.' +
          '<p>Consulta para este CEP e a embalagem prevista. O valor final, o serviço e o prazo ' +
          'serão confirmados pela equipe antes de qualquer cobrança. Esta média não é uma tarifa garantida.</p></div>'
        : '<p class="shipping-note"><strong>Frete sob consulta.</strong> A Frenet retornou serviços, ' +
          'mas ainda não há uma estimativa confiável para exibir. A equipe confirmará a entrega.</p>';
      updateGrandTotal();
      updateCheckoutAvailability();
      return;
    }

    if (data?.status === 'no_options' || !freightOptions.length) {
      selectedShipping = null;
      if (shippingProvider) shippingProvider.textContent = data?.provider || 'transportadoras';
      shippingOptionsHost.innerHTML = data?.error
        ? '<p class="shipping-note">Não foi possível consultar a entrega agora. Tente novamente mais tarde.</p>'
        : '<p class="shipping-note">Nenhuma opção de entrega automática foi encontrada para este CEP.</p>';
      updateGrandTotal();
      updateCheckoutAvailability();
      return;
    }

    if (shippingProvider) shippingProvider.textContent = data.provider || 'Frenet';
    shippingOptionsHost.innerHTML = freightOptions.map((option, index) => {
      const id = 'shipping-' + index;
      const prazo = Number(option.delivery_days || 0);
      return '<label class="shipping-option" for="' + id + '">' +
        '<input id="' + id + '" type="radio" name="shipping-service" value="' + escapeHtml(option.code) + '">' +
        '<span class="shipping-option__main"><b>' + escapeHtml(option.carrier || option.service) + '</b><small>' + escapeHtml(option.service || '') + (prazo ? ' · prazo informado: ' + prazo + ' dia' + (prazo === 1 ? '' : 's') : '') + '</small></span>' +
        '<strong>' + money(option.price) + '</strong>' +
      '</label>';
    }).join('') + '<p class="shipping-calibration-note">Escolha a opção de entrega e confira o total antes de pagar.</p>';

    shippingOptionsHost.querySelectorAll('input[name="shipping-service"]').forEach((input) => {
      input.addEventListener('change', () => {
        selectedShipping = freightOptions.find((option) => String(option.code) === String(input.value)) || null;
        if (selectedShipping) window.CenterCupulas?.sendWebEvent?.('shipping_option_selected', {
          placement: 'cart_shipping', ctaText: 'option_selected'
        });
        updateGrandTotal();
        updateCheckoutAvailability();
      });
    });

    updateGrandTotal();
    updateCheckoutAvailability();
  };

  const refreshFreight = async () => {
    const seq = ++freightRequestSeq;
    shippingRequest?.abort();
    if (retryDelivery) retryDelivery.hidden = true;
    if (pickupSelected) return;
    const cep = onlyDigits(cepInput?.value);
    if (!preview?.packaging?.packages?.length || cep.length !== 8) {
      selectedShipping = null;
      freightOptions = [];
      freightProviderConfigured = false;
      if (shippingBox) shippingBox.hidden = true;
      updateGrandTotal();
      updateCheckoutAvailability();
      return;
    }

    selectedShipping = null;
    freightOptions = [];
    if (shippingBox) shippingBox.hidden = false;
    if (shippingProvider) shippingProvider.textContent = 'calculando';
    if (shippingOptionsHost) shippingOptionsHost.innerHTML = '<p class="shipping-note">Consultando transportadoras…</p>';
    updateGrandTotal();
    updateCheckoutAvailability();

    const controller = new AbortController();
    shippingRequest = controller;
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch('/api/frete', {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({
          recipientCep: cep,
          shipmentValue: preview.product_total,
          packages: preview.packaging.packages
        })
      });
      const data = await response.json();
      if (seq !== freightRequestSeq) return;
      if (response.status === 503 && data.error === 'frenet_not_configured') {
        renderFreightState(data);
        return;
      }
      if (!response.ok) {
        renderFreightState({ status: 'no_options', provider: 'Frete', error: 'unavailable' });
        return;
      }
      renderFreightState(data);
    } catch {
      if (seq !== freightRequestSeq) return;
      renderFreightState({ status: 'no_options', provider: 'Frete', error: 'unavailable' });
    } finally {
      window.clearTimeout(timeout);
      if (shippingRequest === controller) shippingRequest = null;
    }
  };

  retryDelivery?.addEventListener('click', () => {
    if (!isSubmitting && !pickupSelected && !shippingRequest) void refreshFreight();
  });

  const choosePickup = () => {
    ++freightRequestSeq;
    selectedShipping = { code: 'STORE_PICKUP', price: 0, carrier: 'Retirada no local', service: 'Retirada no local' };
    freightOptions = [];
    freightProviderConfigured = false;
    if (shippingBox) shippingBox.hidden = true;
    updateGrandTotal();
    updateCheckoutAvailability();
  };

  const updateFulfillmentMode = () => {
    pickupSelected = pickupEnabled &&
      checkoutForm?.querySelector('input[name="fulfillment"]:checked')?.value === 'pickup';
    if (deliveryAddress) {
      deliveryAddress.hidden = pickupSelected;
      deliveryAddress.querySelectorAll('input').forEach((field) => {
        if (field.name !== 'complement') field.required = !pickupSelected;
      });
    }
    if (pickupSelected) choosePickup();
    else {
      selectedShipping = null;
      if (preview && onlyDigits(cepInput?.value).length === 8) void refreshFreight();
      else {
        if (shippingBox) shippingBox.hidden = true;
        updateGrandTotal();
        updateCheckoutAvailability();
      }
    }
  };
  checkoutForm?.querySelectorAll('input[name="fulfillment"]').forEach((radio) => {
    radio.addEventListener('change', updateFulfillmentMode);
  });

  const renderPreview = (data) => {
    previewLoading = false;
    preview = data;
    if (!data || data.status !== 'ok') return;
    const byId = new Map((data.items || []).map((item) => [item.id, item]));
    document.querySelectorAll('[data-cart-id]').forEach((row) => {
      const priced = byId.get(row.dataset.cartId);
      const line = row.querySelector('[data-cart-line]');
      if (priced && line) line.textContent = money(priced.line_total);
    });
    if (subtotalEl) subtotalEl.textContent = money(data.subtotal_before_discount);
    if (discountRow) discountRow.hidden = !data.discount?.unlocked;
    if (discountEl) discountEl.textContent = data.discount?.unlocked ? '- ' + money(data.discount.amount) : money(0);
    if (progressEl) {
      const discountPercent = Math.max(0, Math.min(99, Number(data.discount?.percent || 0)));
      const discountLabel = discountPercent.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
      if (data.promotion?.type === 'kit_2_99_90' && data.promotion.applied) {
        progressEl.hidden = false;
        progressEl.textContent = 'Kit de 2 cúpulas cônicas. Preço conforme o tecido selecionado; quantidade alterada por kit.';
        progressEl.className = 'cart-progress cart-progress--ok';
      } else if (data.promotion?.applied) {
        progressEl.hidden = false;
        progressEl.textContent = 'Desconto de ' + discountLabel + ' na segunda cúpula de algodão aplicado.';
        progressEl.className = 'cart-progress cart-progress--ok';
      } else if (discountPercent <= 0) {
        progressEl.textContent = '';
        progressEl.className = 'cart-progress';
        progressEl.hidden = true;
      } else if (data.discount?.unlocked) {
        progressEl.hidden = false;
        progressEl.textContent = discountLabel + ' de desconto aplicado ao valor de fabricação.';
        progressEl.className = 'cart-progress cart-progress--ok';
      } else {
        progressEl.hidden = false;
        progressEl.textContent = 'Faltam ' + money(data.discount?.amount_to_unlock || 0) + ' em produtos para liberar ' + discountLabel + ' de desconto sobre a fabricação.';
        progressEl.className = 'cart-progress';
      }
    }
    if (totalEl) totalEl.textContent = money(data.product_total);
    updateGrandTotal();
    // Logistics/packaging estimation remains server-side. Keep operational
    // previews out of the storefront; they are irrelevant to the buyer.
    if (packagingSummary) packagingSummary.hidden = true;
    updateCheckoutAvailability();
    if (pickupSelected) choosePickup();
    else if (onlyDigits(cepInput?.value).length === 8) refreshFreight();
  };

  const refreshPreview = async () => {
    const items = apiItems();
    const seq = ++requestSeq;
    ++freightRequestSeq;
    selectedShipping = null;
    freightOptions = [];
    freightProviderConfigured = false;
    preview = null;
    previewLoading = items.length > 0;
    updateGrandTotal();
    if (!items.length) {
      if (shippingBox) shippingBox.hidden = true;
      if (statusBox && !receipt && !paymentReturn && !isSubmitting && retryPreview?.dataset.failed) statusBox.hidden = true;
      if (checkoutButton) checkoutButton.disabled = true;
      updateGrandTotal();
      return;
    }
    if (checkoutButton) checkoutButton.disabled = true;
    if (items.some(item => item.format === 'bell')) {
      previewLoading = false;
      if (shippingBox) shippingBox.hidden = true;
      if (totalEl) totalEl.textContent = 'Indisponível';
      setStatus('warning', '<strong>O modelo sino não é mais fabricado.</strong><p>Retire esse item do carrinho para continuar com os demais produtos.</p>');
      updateCheckoutAvailability();
      return;
    }
    if (retryPreview) retryPreview.hidden = true;
    if (totalEl) totalEl.textContent = 'Calculando…';
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(ENDPOINT, {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ action: 'preview', items })
      });
      if (response.status >= 500 || response.status === 429) throw Error('preview_unavailable');
      const data = await response.json();
      if (seq !== requestSeq) return;
      if (!response.ok || data.status !== 'ok') {
        previewLoading = false;
        if (subtotalEl) subtotalEl.textContent = '—';
        if (grandTotalEl) grandTotalEl.textContent = '—';
        setStatus('warning', '<strong>Este pedido precisa de revisão.</strong><p>Uma das configurações ainda não tem segurança suficiente para preço automático. Você pode falar com a equipe pelo WhatsApp.</p>');
        if (totalEl) totalEl.textContent = 'Sob consulta';
        return;
      }
      if (statusBox && !receipt && !paymentReturn) statusBox.hidden = true;
      if (retryPreview) delete retryPreview.dataset.failed;
      renderPreview(data);
    } catch {
      if (seq !== requestSeq) return;
      previewLoading = false;
      if (!receipt && !paymentReturn) {
        setStatus('warning', '<strong>Não foi possível atualizar o preço agora.</strong><p>Confira a conexão e tente novamente.</p>');
        if (retryPreview) { retryPreview.hidden = false; retryPreview.dataset.failed = '1'; }
      }
      if (subtotalEl) subtotalEl.textContent = '—';
      if (grandTotalEl) grandTotalEl.textContent = '—';
      if (totalEl) totalEl.textContent = 'Indisponível';
    } finally {
      window.clearTimeout(timeout);
    }
  };

  retryPreview?.addEventListener('click', () => {
    if (!isSubmitting && !receipt && !previewLoading && cart.read().length) void refreshPreview();
  });

  const schedulePreview = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(refreshPreview, 180);
  };

  const cartUpdated = () => {
    shippingRequest?.abort();
    notifyCart('');
    if (subtotalEl) subtotalEl.textContent = 'Calculando…';
    if (totalEl) totalEl.textContent = 'Calculando…';
    if (discountRow) discountRow.hidden = true;
    if (progressEl) progressEl.hidden = true;
    if (shippingBox) shippingBox.hidden = true;
    ++requestSeq;
    ++freightRequestSeq;
    previewLoading = true;
    preview = null;
    selectedShipping = null;
    freightOptions = [];
    freightProviderConfigured = false;
    updateGrandTotal();
    updateCheckoutAvailability();
    renderItems();
    schedulePreview();
  };
  window.addEventListener('center-cart-change', cartUpdated);
  window.addEventListener('center-cart-restored', event => {
    if (isSubmitting || receipt || JSON.stringify(event.detail) === renderedItems) return;
    cartUpdated();
    notifyCart('Carrinho atualizado. Confira os itens e a entrega.');
  });

  const onlyDigits = (value) => String(value || '').replace(/\D/g, '');

  const formatCep = (value) => {
    const digits = onlyDigits(value).slice(0, 8);
    return digits.length > 5 ? digits.slice(0, 5) + '-' + digits.slice(5) : digits;
  };

  const addressFields = {
    street: streetInput,
    neighborhood: neighborhoodInput,
    city: cityInput,
    state: stateInput
  };

  // Remove only values populated by the CEP service; never discard manual edits.
  const clearAutoFilledAddress = () => {
    for (const [field, value] of Object.entries(autoFilledAddress)) {
      if (addressFields[field]?.value === value) addressFields[field].value = '';
    }
    autoFilledAddress = {};
  };

  const lookupCep = async () => {
    if (!cepInput) return;
    const cep = onlyDigits(cepInput.value);
    cepInput.value = formatCep(cep);
    if (cep.length !== 8) {
      if (cepStatus) {
        cepStatus.textContent = cep.length ? 'Digite os 8 números do CEP.' : '';
        cepStatus.className = 'field-inline-status';
      }
      return;
    }
    if (lastKnownCep === cep || addressRequest?.cep === cep) return;
    const seq = ++cepLookupSeq;
    const controller = new AbortController();
    addressRequest?.controller.abort();
    addressRequest = { cep, controller };
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    if (retryAddress) retryAddress.hidden = true;
    if (cepStatus) {
      cepStatus.textContent = 'Buscando endereço…';
      cepStatus.className = 'field-inline-status is-loading';
    }

    try {
      const response = await fetch(CEP_ENDPOINT, {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ cep })
      });
      const data = await response.json();
      if (seq !== cepLookupSeq || onlyDigits(cepInput.value) !== cep) return;
      if (!response.ok) throw new Error('cep_error');

      clearAutoFilledAddress();
      for (const [field, input] of Object.entries(addressFields)) {
        const value = String(data[field] || '').trim();
        if (input && !input.value.trim() && value) {
          input.value = field === 'state' ? value.toUpperCase().slice(0, 2) : value;
          autoFilledAddress[field] = input.value;
        }
      }
      lastKnownCep = cep;
      if (cepStatus) {
        cepStatus.textContent = 'Endereço encontrado. Confira o número e os demais dados.';
        cepStatus.className = 'field-inline-status is-ok';
      }
      refreshFreight();
    } catch {
      if (seq !== cepLookupSeq || onlyDigits(cepInput.value) !== cep) return;
      if (cepStatus) {
        cepStatus.textContent = 'Não foi possível localizar o CEP. Confira os números ou preencha o endereço manualmente.';
        cepStatus.className = 'field-inline-status is-warning';
      }
      if (retryAddress) retryAddress.hidden = false;
    } finally {
      window.clearTimeout(timeout);
      if (addressRequest?.controller === controller) addressRequest = null;
    }
  };

  retryAddress?.addEventListener('click', () => {
    if (!isSubmitting && !pickupSelected) void lookupCep();
  });

  cepInput?.addEventListener('input', () => {
    if (pickupSelected) return;
    const cep = onlyDigits(cepInput.value);
    const formatted = formatCep(cep);
    if (formatted !== cepInput.value) {
      const left = onlyDigits(cepInput.value.slice(0, cepInput.selectionStart ?? cepInput.value.length)).length;
      cepInput.value = formatted;
      const cursor = left + (left > 5 ? 1 : 0);
      cepInput.setSelectionRange?.(cursor, cursor);
    }
    if (cep.length === 8 && (lastKnownCep === cep || addressRequest?.cep === cep)) return;
    addressRequest?.controller.abort();
    addressRequest = null;
    shippingRequest?.abort();
    if (shippingBox) shippingBox.hidden = true;
    if (retryAddress) retryAddress.hidden = true;
    ++cepLookupSeq;
    ++freightRequestSeq;
    if (lastKnownCep !== cep) {
      clearAutoFilledAddress();
      lastKnownCep = '';
    }
    selectedShipping = null;
    freightOptions = [];
    freightProviderConfigured = false;
    updateGrandTotal();
    updateCheckoutAvailability();
    if (cep.length === 8) lookupCep();
    else {
      if (shippingBox) shippingBox.hidden = true;
      if (cepStatus) {
        cepStatus.textContent = cep.length ? 'Digite os 8 números do CEP.' : '';
        cepStatus.className = 'field-inline-status';
      }
    }
  });
  cepInput?.addEventListener('blur', () => {
    if (!retryAddress || retryAddress.hidden) void lookupCep();
  });

  // Preserve a retry identifier for this exact checkout payload, without
  // storing addresses or customer names in sessionStorage.
  async function checkoutAttemptFor(payload) {
    const uuid = window.crypto?.randomUUID?.();
    if (!uuid) return null; // Legacy browsers keep the current safe server flow.
    try {
      const digest=await window.crypto.subtle.digest('SHA-256',
        new TextEncoder().encode(JSON.stringify(payload)));
      const fingerprint=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
      const current=JSON.parse(sessionStorage.getItem(CHECKOUT_ATTEMPT_KEY)||'null');
      if(current?.fingerprint===fingerprint &&
         typeof current.id==='string' &&
         /^[0-9a-f-]{36}$/i.test(current.id) &&
         Date.now()-Number(current.at)<30*60*1000) return current.id;
      sessionStorage.setItem(CHECKOUT_ATTEMPT_KEY,
        JSON.stringify({id:uuid,fingerprint,at:Date.now()}));
    }catch{ /* Storage/crypto unavailable; the provider still verifies all payments. */ }
    return uuid;
  }

  checkoutForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const items = apiItems();
    if (isSubmitting || !items.length) return;
    if (!checkoutForm.reportValidity()) return;
    if (isPromoKitInCart() && !checkoutProEnabled) {
      setStatus('warning','<strong>Compra online temporariamente indisponível.</strong><p>O kit é vendido somente pelo pagamento seguro do site. Tente novamente mais tarde.</p>');
      return;
    }
    if (checkoutProEnabled && !selectedShipping) {
      setStatus('warning', '<strong>Escolha uma opção de entrega ou retirada.</strong>');
      return;
    }
    // Open the provider in a separate tab during the buyer's click. Browsers can
    // block windows opened only AFTER the asynchronous checkout request.
    // This keeps the original Center tab available to monitor the Pix confirmation.
    let paymentTab = null;
    if (checkoutProEnabled) {
      try {
        paymentTab = window.open('', '_blank');
        if (paymentTab) {
          paymentTab.opener = null;
          paymentTab.document.title = 'Preparando pagamento | Center Cúpulas';
          paymentTab.document.body.innerHTML =
            '<main style="max-width:36rem;margin:12vh auto;padding:2rem;font:16px/1.6 system-ui,sans-serif;color:#302018">' +
            '<h1>Preparando o pagamento seguro…</h1>' +
            '<p>Aguarde enquanto conectamos você ao Mercado Pago. Volte à aba da Center Cúpulas para acompanhar a confirmação.</p></main>';
        }
      } catch { paymentTab = null; }
    }
    isSubmitting = true;
    window.CenterCupulas?.sendWebEvent?.('checkout_attempt', {
      placement: 'cart_checkout', ctaText: checkoutProEnabled ? 'mercado_pago' : 'manual_quote'
    });

    const formData = new FormData(checkoutForm);
    const customer = {
      name: formData.get('name'),
      phone: formData.get('phone'),
      email: formData.get('email'),
      cep: pickupSelected ? '' : formData.get('cep'),
      street: pickupSelected ? '' : formData.get('street'),
      number: pickupSelected ? '' : formData.get('number'),
      complement: pickupSelected ? '' : formData.get('complement'),
      neighborhood: pickupSelected ? '' : formData.get('neighborhood'),
      city: pickupSelected ? '' : formData.get('city'),
      state: pickupSelected ? '' : formData.get('state'),
      notes: formData.get('notes')
    };

    checkoutButton.disabled = true;
    checkoutButton.textContent = checkoutProEnabled ? 'Preparando pagamento…' : 'Enviando…';
    setStatus('info', checkoutProEnabled
      ? '<strong>Preparando seu pagamento seguro…</strong><p>Você será direcionado ao Mercado Pago.</p>'
      : '<strong>Enviando seu pedido para a Center Cúpulas…</strong>');

    try {
      if (checkoutProEnabled) {
        if (!selectedShipping) throw new Error('shipping_required');
        const checkoutPayload = {
          items,customer,
          shippingSelection:{code:selectedShipping.code,price:Number(selectedShipping.price),
            productTotal:Number(preview.product_total)}
        };
        const checkout_attempt_id=await checkoutAttemptFor(checkoutPayload);
        const response = await fetch('/api/mercadopago/create-checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({...checkoutPayload,checkout_attempt_id})
        });
        const data = await response.json();
        if (!response.ok || !data.checkout_url) throw new Error(data.error || 'payment_unavailable');
        const url = new URL(data.checkout_url);
        if (url.protocol !== 'https:' || !/(^|\.)mercadopago\.com(\.br)?$/.test(url.hostname)) {
          throw new Error('invalid_payment_url');
        }
        // The browser-held signed proof is NOT payment approval; it only lets
        // these tabs check the true server-confirmed order status.
        const activeReceipt = data.status_reference && data.status_proof ? {
          reference: data.status_reference, proof: data.status_proof,
          code: data.quote_code, fulfillment: pickupSelected ? 'pickup' : 'delivery',
          at: Date.now()
        } : null;
        if (!activeReceipt) throw new Error('receipt_unavailable');
        receipt = activeReceipt;
        paymentCheckoutUrl = url.href;
        try { sessionStorage.setItem(receiptKey, JSON.stringify(activeReceipt)); } catch {}
        // If Mercado Pago returns inside the provider tab, it must be able
        // to see its OWN receipt proof, independent of the original Center tab.
        if (paymentTab) {
          try { paymentTab.sessionStorage.setItem(receiptKey, JSON.stringify(activeReceipt)); } catch {}
        }
        window.CenterCupulas?.sendWebEvent?.('cart_checkout_started', { placement: 'cart_checkout', ctaText: data.quote_code });
        let providerOpened = false;
        if (paymentTab && !paymentTab.closed) {
          try {
            paymentTab.location.replace(url.href);
            providerOpened = true;
          } catch { /* Browser blocked the new tab; show a direct, safe link instead. */ }
        }
        checkoutButton.textContent = 'Aguardando confirmação…';
        setStatus('info', '<strong>Pagamento preparado.</strong><p>Seu pedido ' +
          escapeHtml(data.quote_code) +
          ' está aguardando pagamento. O Mercado Pago ' +
          (providerOpened ? 'foi aberto em outra aba.' : 'pode ser aberto pelo botão abaixo.') +
          ' Após pagar com Pix, volte a esta aba para ver a confirmação automática. <b>Não pague duas vezes.</b></p>' +
          paymentLinkHtml() +
          '<button type="button" class="button" data-check-payment-status>Consultar pagamento</button>');
        statusBox?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        void checkPaymentStatus();
        return;
      }
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ action: 'submit', items, customer, shippingSelection: selectedShipping ? { code: selectedShipping.code } : null })
      });
      const data = await response.json();
      if (!response.ok && (data.error === 'shipping_service_required' || data.error === 'shipping_service_invalid')) {
        if (Array.isArray(data.shipping_options)) {
          renderFreightState({ status: 'ok', provider: 'Frenet', options: data.shipping_options });
        } else {
          refreshFreight();
        }
        throw new Error('Escolha uma opção de frete antes de continuar.');
      }
      if (!response.ok || !data.submitted) throw new Error(data.error || 'checkout_error');

      cart.clear();
      const message = [
        'Olá! Montei meu pedido no site da Center Cúpulas e gostaria de confirmar os detalhes.',
        '',
        'Código: ' + data.quote_code,
        'Produtos: ' + money(data.product_total),
        'Frete: ' + (data.freight != null ? money(data.freight) : 'a confirmar'),
        'Total: ' + money(data.total),
        '',
        'Podem me orientar sobre os próximos passos?'
      ].join('\n');
      const wa = 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(message);

      document.querySelector('[data-checkout-layout]')?.classList.add('is-complete');
      setStatus('success',
        '<strong>Pedido recebido!</strong>' +
        '<p>Seu código é <b>' + escapeHtml(data.quote_code) + '</b>. Produtos: <b>' + money(data.product_total) + '</b>' + (data.freight != null ? ' · Frete: <b>' + money(data.freight) + '</b> · Total: <b>' + money(data.total) + '</b>.' : '. O frete será confirmado pela equipe.') + '</p>' +
        '<a class="button button--whatsapp" href="' + wa + '" target="_blank" rel="noopener noreferrer">Continuar pelo WhatsApp <span aria-hidden="true">↗</span></a>'
      );
      window.CenterCupulas?.sendWebEvent?.('cart_checkout_submitted', { placement: 'cart_checkout', ctaText: data.quote_code });
    } catch (error) {
      // A checkout preparation failed; close its temporary window if still open.
      if (paymentTab) { try { paymentTab.close(); } catch {} }
      // Never send addresses, contact fields or raw error strings to analytics.
      window.CenterCupulas?.sendWebEvent?.('checkout_error', {
        placement: 'cart_checkout', ctaText: 'checkout_failed'
      });
      const message = error?.message === 'format_discontinued'
        ? 'O modelo sino não é mais fabricado. Retire esse item do carrinho para continuar.'
        : error?.message === 'payment_account_authentication_failed'
        ? 'O pagamento está temporariamente indisponível. Nossa equipe está ajustando a conexão com o Mercado Pago.'
        : error?.message === 'payment_account_verification_required'
        ? 'O Mercado Pago solicitou uma atualização cadastral da loja. Tente novamente mais tarde.'
        : error?.message === 'payment_provider_unavailable'
        ? 'O Mercado Pago não conseguiu iniciar o pagamento. Tente novamente em alguns instantes.'
        : error?.message === 'quote_unavailable'
        ? 'Não foi possível concluir a preparação do pedido. Tente novamente.'
        : error?.message === 'receipt_unavailable'
        ? 'O pedido não pôde ser acompanhado com segurança. Nenhuma nova cobrança deve ser tentada antes de confirmar o status do pedido.'
        : error?.message === 'checkout_already_paid'
        ? 'Esta tentativa já foi paga. Consulte seu pedido antes de iniciar outro pagamento.'
        : error?.message === 'checkout_attempt_conflict'
        ? 'As condições do pedido mudaram. Confira o valor atualizado antes de tentar novamente.'
        : error?.message === 'price_changed' ? 'O valor foi atualizado. Confira novamente o frete e o total antes de pagar.'
        : error?.message === 'shipping_required' ? 'Escolha um frete válido antes de pagar.'
        : error?.message === 'Escolha uma opção de frete antes de continuar.'
        ? 'Escolha uma opção de frete para enviar o pedido.'
        : 'Revise os dados e tente novamente. Se continuar, fale com a equipe pelo WhatsApp.';
      if (['price_changed','checkout_attempt_conflict'].includes(error?.message)) {
        try { sessionStorage.removeItem(CHECKOUT_ATTEMPT_KEY); } catch {}
        refreshPreview();
      }
      setStatus('error', '<strong>Confira os dados do pedido.</strong><p>' + escapeHtml(message) + '</p>');
      isSubmitting = false;
      checkoutButton.textContent = checkoutProEnabled ? 'Ir para pagamento seguro' : 'Enviar pedido para confirmação';
      updateCheckoutAvailability();
    }
  });

  // The payment flow is enabled only when the server confirms *all* required
  // production credentials and shipping settings. Otherwise keep WhatsApp quoting.
  (async () => {
    try {
      const response = await fetch('/api/mercadopago/status', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      checkoutProEnabled = data.checkout_enabled === true;
      pickupEnabled = false; // Checkout público oferece somente entrega.
      if (fulfillmentPicker) fulfillmentPicker.hidden = !pickupEnabled;
      if (!pickupEnabled) {
        const deliveryRadio = checkoutForm?.querySelector('input[name="fulfillment"][value="delivery"]');
        if (deliveryRadio) deliveryRadio.checked = true;
      }
      updateFulfillmentMode();
      if (flowNote) flowNote.textContent = checkoutProEnabled
        ? 'Revise o total com frete e finalize pelo Mercado Pago.'
        : isPromoKitInCart()
          ? 'Pagamento indisponível no momento. Tente novamente mais tarde.'
          : 'Nenhum pagamento é cobrado nesta etapa. A equipe confirmará o pedido.';
      if (heroDescription) heroDescription.textContent = checkoutProEnabled
        ? 'Confira os itens e informe o CEP para calcular a entrega.'
        : 'Confira os produtos e calcule sua entrega.';
      if (checkoutButton) checkoutButton.textContent = checkoutProEnabled
        ? 'Ir para pagamento seguro' : 'Enviar pedido para confirmação';
      updateCheckoutAvailability();
    } catch { /* the manual quote flow remains available */ }
  })();


  const paymentReturn = new URLSearchParams(window.location.search).get('payment');
  const receiptKey = 'center-cupulas-payment-receipt';
  let receipt = null;
  let paymentCheckoutUrl = null;
  try {
    const stored=JSON.parse(sessionStorage.getItem(receiptKey)||'null');
    if(stored && typeof stored.reference==='string' && typeof stored.proof==='string' &&
       Number.isFinite(stored.at) && Date.now()-stored.at<24*60*60*1000) receipt=stored;
  } catch { /* Session storage can be unavailable in private browsers. */ }
  // A return from Mercado Pago can occur in a different tab. Always restore
  // outstanding status from this tab, not only on ?payment=return.
  if (receipt) isSubmitting = true;

  const paymentLinkHtml = () => paymentCheckoutUrl
    ? '<p><a class="button button--dark" href="' + escapeHtml(paymentCheckoutUrl) +
      '" target="_blank" rel="noopener noreferrer">Abrir ou voltar ao Mercado Pago ↗</a></p>'
    : '';
  let statusAttempts=0;
  let statusTimer=null;
  let checkingStatus=false;
  const checkPaymentStatus = async () => {
    if(!receipt || checkingStatus) return;
    checkingStatus=true;
    statusAttempts++;
    try{
      const response=await fetch('/api/mercadopago/order-status',{
        method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',
        cache:'no-store',
        body:JSON.stringify({reference:receipt.reference,proof:receipt.proof})
      });
      const result=await response.json();
      if(response.ok && result.state==='confirmed'){
        if(statusTimer)window.clearTimeout(statusTimer);
        const receiptFulfillment = receipt?.fulfillment;
        try{
          sessionStorage.removeItem(receiptKey);
          sessionStorage.removeItem(CHECKOUT_ATTEMPT_KEY);
        }catch{}
        receipt=null;
        paymentCheckoutUrl=null;
        document.querySelector('[data-checkout-layout]')?.classList.add('is-complete');
        // Only a verified paid order registered in the production queue clears the cart.
        cart.clear();
        renderItems();
        setStatus('success','<strong>Pagamento confirmado!</strong><p>Pedido '+
          escapeHtml(result.order_code||result.reference_code||'')+
          ' registrado e encaminhado à fila de produção.</p>'+
          (receiptFulfillment === 'pickup'
            ? '<p><strong>Retirada:</strong> Rua Cachoeira Buriti, 44 — Itaquera, São Paulo/SP. Combine o dia e horário antes de comparecer.</p>'
            : '<p>Obrigado por comprar na Center Cúpulas.</p>')+
          '<p><a href="meus-pedidos.html">Acompanhar em Meus Pedidos</a></p>');
        return;
      }
      if(response.ok && result.state==='processing'){
        setStatus('info','<strong>Pagamento identificado.</strong><p>Estamos finalizando o registro do pedido na produção. '+
          'Você não precisa pagar novamente.</p>' + paymentLinkHtml() +
          '<button type="button" class="button" data-check-payment-status>Consultar situação</button>');
      } else if(response.ok && result.state==='pending'){
        setStatus('info','<strong>Pagamento iniciado anteriormente.</strong><p>Se você já pagou, '+
          'a atualização pode levar alguns instantes. Não realize outro pagamento enquanto aguarda.</p>' +
          paymentLinkHtml() +
          '<button type="button" class="button" data-check-payment-status>Consultar situação</button>');
      } else {
        setStatus('info','<strong>Não foi possível consultar o pedido agora.</strong><p>Seu pagamento '+
          'não será presumido como aprovado. Tente consultar novamente.</p>' +
          paymentLinkHtml() +
          '<button type="button" class="button" data-check-payment-status>Consultar situação</button>');
      }
    }catch {
      setStatus('info','<strong>Consulta temporariamente indisponível.</strong>'+
        '<p>Se você pagou, aguarde a confirmação. Não pague novamente enquanto verifica.</p>' +
        paymentLinkHtml() +
        '<button type="button" class="button" data-check-payment-status>Consultar situação</button>');
    }finally{
      checkingStatus=false;
      if(receipt && statusAttempts<24 && document.visibilityState!=='hidden'){
        statusTimer=window.setTimeout(checkPaymentStatus,5000);
      }
    }
  };
  statusBox?.addEventListener('click',(event)=>{
    if(event.target?.closest?.('[data-check-payment-status]')){
      if(statusTimer)window.clearTimeout(statusTimer);
      statusAttempts=0;
      void checkPaymentStatus();
    }
  });

  // Recheck whenever the shopper comes back from the Mercado Pago tab.
  const resumePaymentCheck = () => {
    if(!receipt || document.visibilityState==='hidden') return;
    if(statusTimer) window.clearTimeout(statusTimer);
    statusAttempts=0;
    void checkPaymentStatus();
  };
  document.addEventListener('visibilitychange', resumePaymentCheck);
  window.addEventListener('focus', resumePaymentCheck);

  if(receipt){
    checkoutButton.disabled = true;
    checkoutButton.textContent = 'Aguardando confirmação…';
    setStatus('info','<strong>Consultando pagamento do pedido ' +
      escapeHtml(receipt.code || '') + '…</strong>' +
      '<p>Você pode permanecer aqui enquanto aguarda o Mercado Pago. Se o Pix já foi pago, não pague novamente.</p>');
    void checkPaymentStatus();
  }else if(paymentReturn==='return'||paymentReturn==='pending'){
    setStatus('info','<strong>Você voltou do Mercado Pago.</strong><p>Confira o aplicativo do seu banco e guarde o comprovante. ' +
      'Se já pagou, não pague novamente; entre em contato com a loja para consultar o pedido.</p>');
  }else if(paymentReturn==='failed'){
    setStatus('warning','<strong>Pagamento não concluído.</strong>'+
      '<p>Seu carrinho foi mantido. Confira a situação no Mercado Pago antes de tentar novamente.</p>');
  }
  renderItems();
  if (cart.read().length) window.CenterCupulas?.sendWebEvent?.('cart_view', {
    placement: 'cart', ctaText: 'cart_has_items'
  });
  refreshPreview();
})();
