/*
 * Велопаспорт — кликабельный прототип (фронтенд-демо без сервера).
 * Соответствует PRD (prd.md): регистрация и валидация владельца,
 * описание велосипеда, контакты, личный кабинет, публичный каталог.
 * Данные хранятся только в памяти вкладки и не сохраняются между
 * перезагрузками страницы (см. раздел 12 PRD).
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------
  // Справочники
  // ---------------------------------------------------------------------

  var PAYMENT_METHODS = [
    { key: 'kaspi_pay', label: 'Kaspi Pay', icon: '📲' },
    { key: 'kaspi_qr', label: 'Kaspi QR', icon: '🔳' },
    { key: 'kaspi_credit', label: 'Kaspi Рассрочка / Kredit', icon: '💳' },
    { key: 'cash', label: 'Наличные при встрече', icon: '💵' },
    { key: 'halyk', label: 'Halyk Homebank', icon: '🏦' },
    { key: 'card', label: 'Visa / Mastercard', icon: '💳' }
  ];

  var BIKE_TYPES = ['Горный', 'Городской', 'Шоссейный', 'Гибрид', 'BMX', 'Складной', 'Электровелосипед'];
  var CONDITIONS = ['Новый', 'Отличное', 'Хорошее', 'Удовлетворительное', 'Требует ремонта'];
  var CONTACT_METHODS = [
    { key: 'phone', label: 'Телефон' },
    { key: 'messenger', label: 'Мессенджеры' },
    { key: 'email', label: 'Email' }
  ];
  var CITIES = ['Алматы', 'Астана', 'Шымкент', 'Караганда', 'Актобе', 'Тараз', 'Павлодар', 'Усть-Каменогорск', 'Другой'];
  var CURRENT_YEAR = new Date().getFullYear();

  // ---------------------------------------------------------------------
  // Состояние приложения (в памяти, без persistence)
  // ---------------------------------------------------------------------

  var state = {
    users: {},          // id -> owner
    bikes: [],          // список объявлений
    currentUserId: null,
    view: 'catalog',    // catalog | bike | register | cabinet
    viewPayload: null,
    cabinetTab: 'listings',
    revealed: {},        // bikeId -> true, контакты раскрыты в этой сессии
    toast: null,
    registerDraft: null,
    catalogFilters: { city: '', bikeType: '', sort: 'newest' }
  };

  var idCounter = 1;
  function nextId(prefix) { return prefix + (idCounter++); }

  // ---------------------------------------------------------------------
  // Утилиты
  // ---------------------------------------------------------------------

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatPrice(n) {
    var num = Number(n) || 0;
    return num.toLocaleString('ru-RU') + ' ₸';
  }

  function maskName(fullName) {
    var parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'Частный продавец';
    if (parts.length === 1) return parts[0];
    return parts[0] + ' ' + parts[1].charAt(0).toUpperCase() + '.';
  }

  function svgPlaceholder(text, bg) {
    var background = bg || '#e2e8f0';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">' +
      '<rect width="100%" height="100%" fill="' + background + '"/>' +
      '<text x="50%" y="50%" font-size="86" text-anchor="middle" dominant-baseline="middle">' + text + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  function fileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function getCurrentUser() {
    return state.currentUserId ? state.users[state.currentUserId] : null;
  }

  function getUserBikes(userId) {
    return state.bikes.filter(function (b) { return b.ownerId === userId; });
  }

  function getPublicCatalogBikes() {
    var list = state.bikes.filter(function (b) {
      var owner = state.users[b.ownerId];
      return b.status === 'active' && owner && owner.verificationStatus === 'verified';
    });
    var f = state.catalogFilters;
    if (f.city) list = list.filter(function (b) { return state.users[b.ownerId].city === f.city; });
    if (f.bikeType) list = list.filter(function (b) { return b.bikeType === f.bikeType; });
    list = list.slice();
    if (f.sort === 'price_asc') list.sort(function (a, b) { return a.price - b.price; });
    else if (f.sort === 'price_desc') list.sort(function (a, b) { return b.price - a.price; });
    else list.sort(function (a, b) { return b.createdAt - a.createdAt; });
    return list;
  }

  function paymentLabel(key) {
    var m = PAYMENT_METHODS.filter(function (p) { return p.key === key; })[0];
    return m ? m.icon + ' ' + m.label : key;
  }

  function showToast(message, type) {
    state.toast = { message: message, type: type || 'info' };
    render();
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      state.toast = null;
      render();
    }, 3200);
  }

  // ---------------------------------------------------------------------
  // Демо-данные
  // ---------------------------------------------------------------------

  function seedDemoData() {
    var owner1 = {
      id: nextId('user_'),
      fullName: 'Асан Ахметов',
      phone: '+7 701 234 56 78',
      email: 'asan.akhmetov@example.kz',
      city: 'Алматы',
      preferredContact: 'phone',
      showPhonePublic: true,
      verificationStatus: 'verified',
      identityDoc: { photoWithIdUrl: svgPlaceholder('🧑%F0%9F%AA%AA', '#dbeafe'), uploadedAt: '20.06.2026' }
    };
    var owner2 = {
      id: nextId('user_'),
      fullName: 'Айгерим Сериккызы',
      phone: '+7 707 555 12 34',
      email: '',
      city: 'Астана',
      preferredContact: 'messenger',
      showPhonePublic: false,
      verificationStatus: 'verified',
      identityDoc: { photoWithIdUrl: svgPlaceholder('🧑%F0%9F%AA%AA', '#fce7f3'), uploadedAt: '15.06.2026' }
    };
    state.users[owner1.id] = owner1;
    state.users[owner2.id] = owner2;

    state.bikes.push({
      id: nextId('bike_'), ownerId: owner1.id,
      manufacturer: 'Trek', brandModel: 'Marlin 7', year: 2022, bikeType: 'Горный',
      frame: 'Алюминий, 18"', wheelSize: '29"', gears: 12, brakeType: 'Гидравлические дисковые',
      condition: 'Хорошее', price: 250000,
      description: 'Велосипед в отличном техническом состоянии, использовался для города и лёгких покатушек по трейлам. Полный сервис пройден в этом сезоне.',
      photos: [svgPlaceholder('🚲'), svgPlaceholder('🚲')],
      bikePassportUrl: svgPlaceholder('📄', '#fef3c7'),
      status: 'active', paymentMethods: ['kaspi_pay', 'kaspi_qr', 'cash'],
      createdAt: Date.now() - 1000 * 60 * 60 * 24 * 2
    });
    state.bikes.push({
      id: nextId('bike_'), ownerId: owner1.id,
      manufacturer: 'Author', brandModel: 'Compact 26', year: 2019, bikeType: 'Городской',
      frame: 'Сталь, 16"', wheelSize: '26"', gears: 7, brakeType: 'Ободные V-brake',
      condition: 'Удовлетворительное', price: 65000,
      description: 'Городской велосипед для повседневных поездок, требует замены цепи.',
      photos: [svgPlaceholder('🚲', '#e0f2fe')],
      bikePassportUrl: svgPlaceholder('📄', '#fef3c7'),
      status: 'active', paymentMethods: ['cash', 'halyk'],
      createdAt: Date.now() - 1000 * 60 * 60 * 24 * 20
    });
    state.bikes.push({
      id: nextId('bike_'), ownerId: owner2.id,
      manufacturer: 'Xiaomi', brandModel: 'Himo Z20', year: 2023, bikeType: 'Электровелосипед',
      frame: 'Алюминий, складная', wheelSize: '20"', gears: 6, brakeType: 'Дисковые механические',
      condition: 'Отличное', price: 320000,
      description: 'Электровелосипед, пробег небольшой, есть оригинальная коробка и зарядное устройство.',
      photos: [svgPlaceholder('🚲', '#fff7ed'), svgPlaceholder('🚲', '#fff7ed'), svgPlaceholder('🚲', '#fff7ed')],
      bikePassportUrl: svgPlaceholder('📄', '#fef3c7'),
      status: 'active', paymentMethods: ['kaspi_pay', 'kaspi_credit', 'card'],
      createdAt: Date.now() - 1000 * 60 * 60 * 24 * 5
    });
    state.bikes.push({
      id: nextId('bike_'), ownerId: owner2.id,
      manufacturer: 'Merida', brandModel: 'Scultura 400', year: 2021, bikeType: 'Шоссейный',
      frame: 'Карбон, 54 см', wheelSize: '28"', gears: 16, brakeType: 'Ободные', condition: 'Хорошее', price: 410000,
      description: 'Шоссейный велосипед для тренировок и шоссейных заездов, карбоновая рама.',
      photos: [svgPlaceholder('🚲', '#f0fdf4')],
      bikePassportUrl: svgPlaceholder('📄', '#fef3c7'),
      status: 'hidden', paymentMethods: ['kaspi_pay'],
      createdAt: Date.now() - 1000 * 60 * 60 * 24 * 40
    });
  }

  function emptyDraft() {
    return {
      step: 1,
      errors: {},
      fullName: '', ownerPhotoDataUrl: null, ownerPhotoName: '',
      bikePassportDataUrl: null, bikePassportName: '', bikePassportIsPdf: false,
      confirmOwner: false,
      manufacturer: '', brandModel: '', year: '', bikeType: '', condition: '', price: '',
      frame: '', wheelSize: '', gears: '', brakeType: '', description: '', photos: [],
      phone: '', city: '', email: '', preferredContact: 'phone', showPhonePublic: true,
      paymentMethods: []
    };
  }

  // ---------------------------------------------------------------------
  // Валидация мастера регистрации
  // ---------------------------------------------------------------------

  function validateStep(draft, step) {
    var errors = {};
    if (step === 1) {
      if (!draft.fullName.trim()) errors.fullName = 'Укажите ФИО владельца.';
      if (!draft.ownerPhotoDataUrl) errors.ownerPhoto = 'Загрузите фото «вы + документ, удостоверяющий личность».';
      if (!draft.bikePassportDataUrl) errors.bikePassport = 'Загрузите паспорт велосипеда (документ, чек или серийный номер).';
      if (!draft.confirmOwner) errors.confirmOwner = 'Подтвердите, что вы владелец и данные достоверны.';
    } else if (step === 2) {
      if (!draft.manufacturer.trim()) errors.manufacturer = 'Укажите производителя.';
      if (!draft.brandModel.trim()) errors.brandModel = 'Укажите марку/модель.';
      var year = Number(draft.year);
      if (!draft.year || isNaN(year) || year < 1970 || year > CURRENT_YEAR) {
        errors.year = 'Введите год выпуска от 1970 до ' + CURRENT_YEAR + '.';
      }
      if (!draft.bikeType) errors.bikeType = 'Выберите тип велосипеда.';
      if (!draft.condition) errors.condition = 'Выберите состояние.';
      var price = Number(draft.price);
      if (!draft.price || isNaN(price) || price <= 0) errors.price = 'Введите корректную цену в тенге.';
    } else if (step === 3) {
      if (!draft.phone.trim()) errors.phone = 'Укажите телефон.';
      if (!draft.city) errors.city = 'Укажите город.';
      if (draft.email && !/^\S+@\S+\.\S+$/.test(draft.email)) errors.email = 'Некорректный email.';
      if (draft.paymentMethods.length === 0) errors.paymentMethods = 'Выберите хотя бы один способ оплаты.';
    }
    return errors;
  }

  // ---------------------------------------------------------------------
  // Рендер: навигация
  // ---------------------------------------------------------------------

  function renderNav() {
    document.querySelectorAll('.nav-link').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.action === 'nav-' + state.view);
    });
    var select = document.getElementById('demo-user-select');
    if (select) {
      var options = ['<option value="">Гость (не авторизован)</option>'];
      Object.keys(state.users).forEach(function (id) {
        var u = state.users[id];
        options.push('<option value="' + id + '">' + escapeHtml(u.fullName) + '</option>');
      });
      select.innerHTML = options.join('');
      select.value = state.currentUserId || '';
    }
  }

  // ---------------------------------------------------------------------
  // Рендер: каталог
  // ---------------------------------------------------------------------

  function viewCatalog() {
    var bikes = getPublicCatalogBikes();
    var f = state.catalogFilters;

    var cityOptions = ['<option value="">Все города</option>'].concat(
      CITIES.map(function (c) { return '<option value="' + c + '"' + (f.city === c ? ' selected' : '') + '>' + c + '</option>'; })
    ).join('');
    var typeOptions = ['<option value="">Все типы</option>'].concat(
      BIKE_TYPES.map(function (t) { return '<option value="' + t + '"' + (f.bikeType === t ? ' selected' : '') + '>' + t + '</option>'; })
    ).join('');

    var cards = bikes.map(renderBikeCard).join('');
    if (!bikes.length) {
      cards = '<div class="empty-state">По заданным фильтрам объявлений не найдено.<br>Попробуйте изменить условия поиска или <button class="btn btn-sm" data-action="nav-register" style="margin-top:10px;">зарегистрировать велосипед</button>.</div>';
    }

    return (
      '<div class="page-heading">' +
        '<div><h1>Каталог велосипедов</h1><p class="page-subtitle">Только проверенные объявления от подтверждённых владельцев.</p></div>' +
        '<button class="btn btn-primary" data-action="nav-register">+ Продать велосипед</button>' +
      '</div>' +
      '<div class="filters-bar">' +
        '<div class="field"><label for="filter-city">Город</label><select id="filter-city" data-action="filter-city">' + cityOptions + '</select></div>' +
        '<div class="field"><label for="filter-type">Тип велосипеда</label><select id="filter-type" data-action="filter-type">' + typeOptions + '</select></div>' +
        '<div class="field"><label for="filter-sort">Сортировка</label>' +
          '<select id="filter-sort" data-action="filter-sort">' +
            '<option value="newest"' + (f.sort === 'newest' ? ' selected' : '') + '>Сначала новые</option>' +
            '<option value="price_asc"' + (f.sort === 'price_asc' ? ' selected' : '') + '>Цена: по возрастанию</option>' +
            '<option value="price_desc"' + (f.sort === 'price_desc' ? ' selected' : '') + '>Цена: по убыванию</option>' +
          '</select>' +
        '</div>' +
      '</div>' +
      '<div class="catalog-grid">' + cards + '</div>'
    );
  }

  function renderBikeCard(bike) {
    var owner = state.users[bike.ownerId];
    var revealed = !!state.revealed[bike.id];
    return (
      '<article class="bike-card">' +
        '<img class="bike-card-photo" src="' + bike.photos[0] + '" alt="Фото: ' + escapeHtml(bike.manufacturer + ' ' + bike.brandModel) + '">' +
        '<div class="bike-card-body">' +
          '<div class="badge-row">' +
            '<span class="badge badge-verified">✅ Проверено</span>' +
            '<span class="badge badge-neutral">' + escapeHtml(bike.bikeType) + '</span>' +
          '</div>' +
          '<h3 class="bike-card-title"><button data-action="open-bike" data-id="' + bike.id + '">' + escapeHtml(bike.manufacturer) + ' ' + escapeHtml(bike.brandModel) + '</button></h3>' +
          '<div class="bike-meta">' + bike.year + ' год · ' + escapeHtml(bike.condition) + ' · ' + escapeHtml(owner.city) + '</div>' +
          '<div class="bike-price">' + formatPrice(bike.price) + '</div>' +
          '<div class="payment-badges">' + bike.paymentMethods.map(function (k) { return '<span class="payment-badge">' + paymentLabel(k) + '</span>'; }).join('') + '</div>' +
          '<div class="contact-box">' + renderContactBox(bike, owner, revealed) + '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function renderContactBox(bike, owner, revealed) {
    if (!revealed) {
      return '<button class="btn btn-sm" data-action="reveal-contacts" data-id="' + bike.id + '">Показать контакты</button>';
    }
    var rows = '';
    rows += '<dt>Город</dt><dd>' + escapeHtml(owner.city) + '</dd>';
    rows += '<dt>Предпочитаемый способ связи</dt><dd>' + escapeHtml(CONTACT_METHODS.filter(function (c) { return c.key === owner.preferredContact; })[0].label) + '</dd>';
    if (owner.showPhonePublic) {
      rows += '<dt>Телефон</dt><dd>' + escapeHtml(owner.phone) + '</dd>';
    } else {
      rows += '<dt>Телефон</dt><dd>Скрыт владельцем — используйте предпочитаемый способ связи</dd>';
    }
    if (owner.email) {
      rows += '<dt>Email</dt><dd>' + escapeHtml(owner.email) + '</dd>';
    }
    return '<dl class="contact-revealed">' + rows + '</dl>';
  }

  // ---------------------------------------------------------------------
  // Рендер: детальная карточка объявления
  // ---------------------------------------------------------------------

  function viewBikeDetail(bikeId) {
    var bike = state.bikes.filter(function (b) { return b.id === bikeId; })[0];
    if (!bike) return '<div class="empty-state">Объявление не найдено. <button class="btn" data-action="nav-catalog">К каталогу</button></div>';
    var owner = state.users[bike.ownerId];
    var revealed = !!state.revealed[bike.id];

    var specRows = [
      ['Производитель', bike.manufacturer],
      ['Марка/модель', bike.brandModel],
      ['Год выпуска', bike.year],
      ['Тип', bike.bikeType],
      ['Состояние', bike.condition],
      ['Материал и размер рамы', bike.frame || '—'],
      ['Диаметр колёс', bike.wheelSize || '—'],
      ['Количество скоростей', bike.gears || '—'],
      ['Тип тормозов', bike.brakeType || '—']
    ].map(function (r) { return '<tr><th>' + r[0] + '</th><td>' + escapeHtml(String(r[1])) + '</td></tr>'; }).join('');

    return (
      '<button class="btn btn-sm" data-action="nav-catalog" style="margin-bottom:14px;">← Назад в каталог</button>' +
      '<div class="bike-detail">' +
        '<div class="bike-detail-header">' +
          '<div>' +
            '<div class="badge-row" style="margin-bottom:8px;">' +
              '<span class="badge badge-verified">✅ Проверено</span>' +
              '<span class="badge badge-neutral">' + escapeHtml(bike.bikeType) + '</span>' +
              (bike.status === 'hidden' ? '<span class="badge badge-hidden">Снято с продажи</span>' : '') +
            '</div>' +
            '<h1 style="margin:0;">' + escapeHtml(bike.manufacturer) + ' ' + escapeHtml(bike.brandModel) + '</h1>' +
            '<p class="page-subtitle">Продавец: ' + escapeHtml(maskName(owner.fullName)) + ' · ' + escapeHtml(owner.city) + '</p>' +
          '</div>' +
          '<div class="bike-price">' + formatPrice(bike.price) + '</div>' +
        '</div>' +
        '<div class="photo-gallery">' + bike.photos.map(function (p) { return '<img src="' + p + '" alt="Фото велосипеда">'; }).join('') + '</div>' +
        '<h2 style="font-size:1.05rem;">Характеристики</h2>' +
        '<table class="spec-table">' + specRows + '</table>' +
        (bike.description ? '<h2 style="font-size:1.05rem;">Описание</h2><p>' + escapeHtml(bike.description) + '</p>' : '') +
        '<h2 style="font-size:1.05rem;">Способы оплаты</h2>' +
        '<div class="payment-badges">' + bike.paymentMethods.map(function (k) { return '<span class="payment-badge">' + paymentLabel(k) + '</span>'; }).join('') + '</div>' +
        '<h2 style="font-size:1.05rem;">Контакты</h2>' +
        renderContactBox(bike, owner, revealed) +
      '</div>'
    );
  }

  // ---------------------------------------------------------------------
  // Рендер: мастер регистрации (3 шага)
  // ---------------------------------------------------------------------

  function viewRegisterWizard() {
    if (!state.registerDraft) state.registerDraft = emptyDraft();
    var draft = state.registerDraft;
    var stepsHtml = ['Владелец и документы', 'Велосипед', 'Контакты и оплата'].map(function (label, i) {
      var n = i + 1;
      var cls = n === draft.step ? 'active' : (n < draft.step ? 'done' : '');
      return '<li class="' + cls + '">' + n + '. ' + label + '</li>';
    }).join('');

    var body;
    if (draft.step === 1) body = stepOwnerHtml(draft);
    else if (draft.step === 2) body = stepBikeHtml(draft);
    else body = stepContactHtml(draft);

    var actions = '<div class="wizard-actions">';
    actions += draft.step > 1 ? '<button class="btn" data-action="wizard-prev">← Назад</button>' : '<button class="btn" data-action="nav-catalog">Отмена</button>';
    actions += draft.step < 3
      ? '<button class="btn btn-primary" data-action="wizard-next">Далее →</button>'
      : '<button class="btn btn-accent" data-action="wizard-submit">Опубликовать объявление</button>';
    actions += '</div>';

    return (
      '<div class="wizard">' +
        '<h1 style="margin-top:0;">Регистрация владельца и велосипеда</h1>' +
        '<ul class="wizard-steps">' + stepsHtml + '</ul>' +
        body + actions +
      '</div>'
    );
  }

  function errField(draft, key) {
    return draft.errors && draft.errors[key] ? '<div class="field-error">' + draft.errors[key] + '</div>' : '';
  }
  function errClass(draft, key) {
    return draft.errors && draft.errors[key] ? ' has-error' : '';
  }

  function stepOwnerHtml(draft) {
    var ownerPhotoPreview = draft.ownerPhotoDataUrl
      ? '<div class="file-preview"><img src="' + draft.ownerPhotoDataUrl + '" alt="Предпросмотр"><span>' + escapeHtml(draft.ownerPhotoName) + '</span></div>'
      : '';
    var passportPreview = draft.bikePassportDataUrl
      ? '<div class="file-preview">' +
          (draft.bikePassportIsPdf ? '<div class="file-chip">📄</div>' : '<img src="' + draft.bikePassportDataUrl + '" alt="Предпросмотр">') +
          '<span>' + escapeHtml(draft.bikePassportName) + '</span></div>'
      : '';

    return (
      '<div class="privacy-note">🔒 Загруженные документы не публикуются в каталоге и видны только вам в личном кабинете.</div>' +
      '<div class="field' + errClass(draft, 'fullName') + '" style="margin-top:14px;">' +
        '<label for="f-fullname">ФИО владельца *</label>' +
        '<input type="text" id="f-fullname" data-bind="fullName" value="' + escapeHtml(draft.fullName) + '" placeholder="Например, Асан Ахметов">' +
        errField(draft, 'fullName') +
      '</div>' +
      '<div class="field' + errClass(draft, 'ownerPhoto') + '">' +
        '<label for="f-owner-photo">Фото «вы + документ, удостоверяющий личность» *</label>' +
        '<div class="file-drop">' +
          '<input type="file" id="f-owner-photo" data-role="owner-photo" accept="image/jpeg,image/png,image/heic">' +
          '<div class="hint">JPG, PNG или HEIC. Держите в кадре лицо и документ одновременно.</div>' +
          ownerPhotoPreview +
        '</div>' +
        errField(draft, 'ownerPhoto') +
      '</div>' +
      '<div class="field' + errClass(draft, 'bikePassport') + '">' +
        '<label for="f-bike-passport">Паспорт велосипеда (документ / чек / серийный номер рамы) *</label>' +
        '<div class="file-drop">' +
          '<input type="file" id="f-bike-passport" data-role="bike-passport" accept="image/*,.pdf">' +
          '<div class="hint">Изображение или PDF.</div>' +
          passportPreview +
        '</div>' +
        errField(draft, 'bikePassport') +
      '</div>' +
      '<div class="field' + errClass(draft, 'confirmOwner') + '">' +
        '<label class="checkbox-row"><input type="checkbox" data-bind="confirmOwner" ' + (draft.confirmOwner ? 'checked' : '') + '> <span>Я являюсь владельцем велосипеда, и указанные данные достоверны *</span></label>' +
        errField(draft, 'confirmOwner') +
      '</div>'
    );
  }

  function stepBikeHtml(draft) {
    var typeOptions = ['<option value="">Выберите тип</option>'].concat(
      BIKE_TYPES.map(function (t) { return '<option value="' + t + '"' + (draft.bikeType === t ? ' selected' : '') + '>' + t + '</option>'; })
    ).join('');
    var conditionOptions = ['<option value="">Выберите состояние</option>'].concat(
      CONDITIONS.map(function (c) { return '<option value="' + c + '"' + (draft.condition === c ? ' selected' : '') + '>' + c + '</option>'; })
    ).join('');

    var photosGrid = draft.photos.map(function (p, i) {
      return '<div class="photo-thumb"><img src="' + p + '" alt="Фото велосипеда ' + (i + 1) + '"><button type="button" data-action="remove-bike-photo" data-index="' + i + '" aria-label="Удалить фото">✕</button></div>';
    }).join('');

    return (
      '<div class="form-grid">' +
        '<div class="field' + errClass(draft, 'manufacturer') + '"><label for="f-manufacturer">Производитель *</label><input type="text" id="f-manufacturer" data-bind="manufacturer" value="' + escapeHtml(draft.manufacturer) + '" placeholder="Trek, Merida, Author...">' + errField(draft, 'manufacturer') + '</div>' +
        '<div class="field' + errClass(draft, 'brandModel') + '"><label for="f-model">Марка/модель *</label><input type="text" id="f-model" data-bind="brandModel" value="' + escapeHtml(draft.brandModel) + '">' + errField(draft, 'brandModel') + '</div>' +
        '<div class="field' + errClass(draft, 'year') + '"><label for="f-year">Год выпуска *</label><input type="number" id="f-year" data-bind="year" value="' + escapeHtml(draft.year) + '" min="1970" max="' + CURRENT_YEAR + '">' + errField(draft, 'year') + '</div>' +
        '<div class="field' + errClass(draft, 'bikeType') + '"><label for="f-type">Тип велосипеда *</label><select id="f-type" data-bind="bikeType">' + typeOptions + '</select>' + errField(draft, 'bikeType') + '</div>' +
        '<div class="field' + errClass(draft, 'condition') + '"><label for="f-condition">Состояние *</label><select id="f-condition" data-bind="condition">' + conditionOptions + '</select>' + errField(draft, 'condition') + '</div>' +
        '<div class="field' + errClass(draft, 'price') + '"><label for="f-price">Цена, ₸ *</label><input type="number" id="f-price" data-bind="price" value="' + escapeHtml(draft.price) + '" min="0">' + errField(draft, 'price') + '</div>' +
        '<div class="field"><label for="f-frame">Материал и размер рамы</label><input type="text" id="f-frame" data-bind="frame" value="' + escapeHtml(draft.frame) + '" placeholder="Алюминий, 18″"></div>' +
        '<div class="field"><label for="f-wheel">Диаметр колёс</label><input type="text" id="f-wheel" data-bind="wheelSize" value="' + escapeHtml(draft.wheelSize) + '" placeholder="26″, 27.5″, 29″..."></div>' +
        '<div class="field"><label for="f-gears">Количество скоростей</label><input type="number" id="f-gears" data-bind="gears" value="' + escapeHtml(draft.gears) + '" min="1"></div>' +
        '<div class="field"><label for="f-brakes">Тип тормозов</label><input type="text" id="f-brakes" data-bind="brakeType" value="' + escapeHtml(draft.brakeType) + '" placeholder="Дисковые, ободные..."></div>' +
        '<div class="field full"><label for="f-desc">Описание</label><textarea id="f-desc" data-bind="description" placeholder="Расскажите об истории велосипеда, обслуживании, дефектах...">' + escapeHtml(draft.description) + '</textarea></div>' +
        '<div class="field full">' +
          '<label for="f-photos">Фотографии велосипеда</label>' +
          '<div class="file-drop">' +
            '<input type="file" id="f-photos" data-role="bike-photos" accept="image/*" multiple>' +
            '<div class="hint">Можно выбрать несколько файлов. Они появятся в каталоге.</div>' +
            (photosGrid ? '<div class="photo-thumb-grid">' + photosGrid + '</div>' : '') +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function stepContactHtml(draft) {
    var cityOptions = ['<option value="">Выберите город</option>'].concat(
      CITIES.map(function (c) { return '<option value="' + c + '"' + (draft.city === c ? ' selected' : '') + '>' + c + '</option>'; })
    ).join('');
    var contactOptions = CONTACT_METHODS.map(function (c) {
      return '<option value="' + c.key + '"' + (draft.preferredContact === c.key ? ' selected' : '') + '>' + c.label + '</option>';
    }).join('');
    var paymentOptions = PAYMENT_METHODS.map(function (p) {
      var checked = draft.paymentMethods.indexOf(p.key) !== -1 ? ' checked' : '';
      return '<label class="payment-method-option"><input type="checkbox" data-bind-payment="' + p.key + '"' + checked + '> ' + p.icon + ' ' + p.label + '</label>';
    }).join('');

    return (
      '<div class="form-grid">' +
        '<div class="field' + errClass(draft, 'phone') + '"><label for="f-phone">Телефон *</label><input type="tel" id="f-phone" data-bind="phone" value="' + escapeHtml(draft.phone) + '" placeholder="+7 7XX XXX XX XX">' + errField(draft, 'phone') + '</div>' +
        '<div class="field' + errClass(draft, 'city') + '"><label for="f-city">Город *</label><select id="f-city" data-bind="city">' + cityOptions + '</select>' + errField(draft, 'city') + '</div>' +
        '<div class="field"><label for="f-email">Email</label><input type="email" id="f-email" data-bind="email" value="' + escapeHtml(draft.email) + '">' + errField(draft, 'email') + '</div>' +
        '<div class="field"><label for="f-preferred">Предпочитаемый способ связи</label><select id="f-preferred" data-bind="preferredContact">' + contactOptions + '</select></div>' +
        '<div class="field full"><label class="checkbox-row"><input type="checkbox" data-bind="showPhonePublic" ' + (draft.showPhonePublic ? 'checked' : '') + '> <span>Показывать телефон в публичном каталоге</span></label></div>' +
        '<div class="field full' + errClass(draft, 'paymentMethods') + '">' +
          '<label>Способы оплаты (минимум один) *</label>' +
          '<div class="payment-methods-grid">' + paymentOptions + '</div>' +
          errField(draft, 'paymentMethods') +
        '</div>' +
      '</div>'
    );
  }

  // ---------------------------------------------------------------------
  // Рендер: личный кабинет
  // ---------------------------------------------------------------------

  function viewCabinet() {
    var user = getCurrentUser();
    if (!user) {
      return (
        '<div class="guest-cta">' +
          '<h1>Личный кабинет</h1>' +
          '<p class="page-subtitle">Войдите в аккаунт, чтобы видеть свои объявления и документы. В прототипе вход происходит автоматически сразу после регистрации велосипеда — можно также переключиться на демо-аккаунт вверху страницы.</p>' +
          '<div class="actions">' +
            '<button class="btn btn-primary" data-action="nav-register">Зарегистрировать велосипед</button>' +
          '</div>' +
        '</div>'
      );
    }

    var tabs = [
      ['listings', 'Мои объявления'],
      ['documents', 'Документы верификации'],
      ['profile', 'Профиль и контакты']
    ].map(function (t) {
      return '<button class="cabinet-tab' + (state.cabinetTab === t[0] ? ' active' : '') + '" data-action="cabinet-tab" data-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('');

    var body;
    if (state.cabinetTab === 'documents') body = cabinetDocumentsHtml(user);
    else if (state.cabinetTab === 'profile') body = cabinetProfileHtml(user);
    else body = cabinetListingsHtml(user);

    return (
      '<div class="cabinet-header">' +
        '<div><h1 style="margin:0;">Здравствуйте, ' + escapeHtml(user.fullName) + '</h1>' +
          '<p class="page-subtitle">Статус верификации: ' + verificationBadge(user.verificationStatus) + '</p></div>' +
        '<button class="btn" data-action="logout">Выйти из аккаунта</button>' +
      '</div>' +
      '<div class="cabinet-tabs">' + tabs + '</div>' +
      body
    );
  }

  function verificationBadge(status) {
    if (status === 'verified') return '<span class="badge badge-verified">✅ Подтверждено</span>';
    if (status === 'rejected') return '<span class="badge badge-hidden">Отклонено</span>';
    return '<span class="badge badge-pending">⏳ На проверке</span>';
  }

  function cabinetListingsHtml(user) {
    var bikes = getUserBikes(user.id);
    if (!bikes.length) {
      return '<div class="empty-state">У вас пока нет объявлений. <button class="btn btn-primary" data-action="nav-register" style="margin-top:10px;">Зарегистрировать велосипед</button></div>';
    }
    var rows = bikes.map(function (bike) {
      var statusBadge = bike.status === 'hidden'
        ? '<span class="badge badge-hidden">Скрыто</span>'
        : '<span class="badge badge-verified">Активно в каталоге</span>';
      var toggleLabel = bike.status === 'hidden' ? 'Вернуть в продажу' : 'Снять с продажи';
      return (
        '<div class="cabinet-listing-row">' +
          '<img src="' + bike.photos[0] + '" alt="">' +
          '<div class="cabinet-listing-info">' +
            '<div class="badge-row" style="margin-bottom:4px;">' + statusBadge + '</div>' +
            '<strong>' + escapeHtml(bike.manufacturer) + ' ' + escapeHtml(bike.brandModel) + '</strong><br>' +
            '<span class="bike-meta">' + bike.year + ' год · ' + formatPrice(bike.price) + '</span>' +
          '</div>' +
          '<div class="cabinet-listing-actions">' +
            '<button class="btn btn-sm" data-action="open-bike" data-id="' + bike.id + '">Просмотр</button>' +
            '<button class="btn btn-sm" data-action="toggle-bike-status" data-id="' + bike.id + '">' + toggleLabel + '</button>' +
            '<button class="btn btn-sm btn-danger" data-action="delete-bike" data-id="' + bike.id + '">Удалить</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
    return rows;
  }

  function cabinetDocumentsHtml(user) {
    var bikes = getUserBikes(user.id);
    var bikePassports = bikes.map(function (b) {
      return '<div class="doc-card"><strong>Паспорт велосипеда: ' + escapeHtml(b.manufacturer) + ' ' + escapeHtml(b.brandModel) + '</strong><img src="' + b.bikePassportUrl + '" alt="Паспорт велосипеда"></div>';
    }).join('');
    return (
      '<div class="private-banner">🔒 Видно только вам</div>' +
      '<div class="doc-card">' +
        '<strong>Фото «вы + документ, удостоверяющий личность»</strong>' +
        '<div>Статус: ' + verificationBadge(user.verificationStatus) + '</div>' +
        '<img src="' + user.identityDoc.photoWithIdUrl + '" alt="Документ владельца">' +
        '<div class="hint" style="margin-top:6px;color:var(--color-text-muted);font-size:0.8rem;">Загружено: ' + escapeHtml(user.identityDoc.uploadedAt) + '</div>' +
      '</div>' +
      (bikePassports || '<p class="page-subtitle">Паспорта велосипедов появятся здесь после регистрации объявлений.</p>')
    );
  }

  function cabinetProfileHtml(user) {
    var cityOptions = CITIES.map(function (c) { return '<option value="' + c + '"' + (user.city === c ? ' selected' : '') + '>' + c + '</option>'; }).join('');
    var contactOptions = CONTACT_METHODS.map(function (c) { return '<option value="' + c.key + '"' + (user.preferredContact === c.key ? ' selected' : '') + '>' + c.label + '</option>'; }).join('');
    return (
      '<div class="private-banner">🔒 Полные контактные данные видно только вам</div>' +
      '<div class="form-grid">' +
        '<div class="field"><label for="p-phone">Телефон</label><input type="tel" id="p-phone" data-profile-bind="phone" value="' + escapeHtml(user.phone) + '"></div>' +
        '<div class="field"><label for="p-email">Email</label><input type="email" id="p-email" data-profile-bind="email" value="' + escapeHtml(user.email) + '"></div>' +
        '<div class="field"><label for="p-city">Город</label><select id="p-city" data-profile-bind="city">' + cityOptions + '</select></div>' +
        '<div class="field"><label for="p-preferred">Предпочитаемый способ связи</label><select id="p-preferred" data-profile-bind="preferredContact">' + contactOptions + '</select></div>' +
        '<div class="field full"><label class="checkbox-row"><input type="checkbox" data-profile-bind="showPhonePublic" ' + (user.showPhonePublic ? 'checked' : '') + '> <span>Показывать телефон в публичном каталоге</span></label></div>' +
      '</div>' +
      '<p class="hint">Изменения сразу отражаются в публичном каталоге при раскрытии контактов.</p>'
    );
  }

  // ---------------------------------------------------------------------
  // Главный рендер
  // ---------------------------------------------------------------------

  function render() {
    renderNav();
    var app = document.getElementById('app');
    var html;
    if (state.view === 'bike') html = viewBikeDetail(state.viewPayload);
    else if (state.view === 'register') html = viewRegisterWizard();
    else if (state.view === 'cabinet') html = viewCabinet();
    else html = viewCatalog();
    app.innerHTML = html;

    var toastEl = document.getElementById('toast-container');
    if (toastEl) {
      toastEl.innerHTML = state.toast
        ? '<div class="toast' + (state.toast.type === 'success' ? ' toast-success' : '') + '" role="status">' + escapeHtml(state.toast.message) + '</div>'
        : '';
    }
  }

  // ---------------------------------------------------------------------
  // Обработчики событий (делегирование)
  // ---------------------------------------------------------------------

  function navigate(view, payload) {
    state.view = view;
    state.viewPayload = payload || null;
    if (view === 'register') state.registerDraft = emptyDraft();
    if (view === 'cabinet') state.cabinetTab = 'listings';
    render();
    window.scrollTo(0, 0);
  }

  function completeRegistration() {
    var draft = state.registerDraft;
    var newUser = {
      id: nextId('user_'),
      fullName: draft.fullName.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      city: draft.city,
      preferredContact: draft.preferredContact,
      showPhonePublic: draft.showPhonePublic,
      verificationStatus: 'pending',
      identityDoc: { photoWithIdUrl: draft.ownerPhotoDataUrl, uploadedAt: new Date().toLocaleDateString('ru-RU') }
    };
    var newBike = {
      id: nextId('bike_'),
      ownerId: newUser.id,
      manufacturer: draft.manufacturer.trim(),
      brandModel: draft.brandModel.trim(),
      year: Number(draft.year),
      bikeType: draft.bikeType,
      frame: draft.frame.trim(),
      wheelSize: draft.wheelSize.trim(),
      gears: draft.gears ? Number(draft.gears) : '',
      brakeType: draft.brakeType.trim(),
      condition: draft.condition,
      price: Number(draft.price),
      description: draft.description.trim(),
      photos: draft.photos.length ? draft.photos.slice() : [svgPlaceholder('🚲')],
      bikePassportUrl: draft.bikePassportDataUrl,
      status: 'active',
      paymentMethods: draft.paymentMethods.slice(),
      createdAt: Date.now()
    };

    state.users[newUser.id] = newUser;
    state.bikes.push(newBike);
    state.currentUserId = newUser.id;
    state.registerDraft = null;

    showToast('Регистрация отправлена. Документы переданы на проверку...', 'info');
    navigate('cabinet');

    setTimeout(function () {
      newUser.verificationStatus = 'verified';
      showToast('Личность подтверждена. Объявление опубликовано в каталоге ✅', 'success');
      render();
    }, 1800);
  }

  function handleClick(e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var action = el.dataset.action;

    if (action === 'nav-catalog') return navigate('catalog');
    if (action === 'nav-register') return navigate('register');
    if (action === 'nav-cabinet') return navigate('cabinet');
    if (action === 'open-bike') return navigate('bike', el.dataset.id);

    if (action === 'reveal-contacts') {
      state.revealed[el.dataset.id] = true;
      return render();
    }

    if (action === 'logout') {
      state.currentUserId = null;
      showToast('Вы вышли из аккаунта.');
      return navigate('catalog');
    }

    if (action === 'cabinet-tab') {
      state.cabinetTab = el.dataset.tab;
      return render();
    }

    if (action === 'toggle-bike-status') {
      var bike = state.bikes.filter(function (b) { return b.id === el.dataset.id; })[0];
      if (bike) bike.status = bike.status === 'hidden' ? 'active' : 'hidden';
      return render();
    }

    if (action === 'delete-bike') {
      if (window.confirm('Удалить это объявление без возможности восстановления?')) {
        state.bikes = state.bikes.filter(function (b) { return b.id !== el.dataset.id; });
        render();
      }
      return;
    }

    if (action === 'remove-bike-photo') {
      var idx = Number(el.dataset.index);
      state.registerDraft.photos.splice(idx, 1);
      return render();
    }

    if (action === 'wizard-prev') {
      state.registerDraft.step -= 1;
      return render();
    }

    if (action === 'wizard-next') {
      var draft1 = state.registerDraft;
      var errors1 = validateStep(draft1, draft1.step);
      draft1.errors = errors1;
      if (Object.keys(errors1).length) return render();
      draft1.step += 1;
      return render();
    }

    if (action === 'wizard-submit') {
      var draft2 = state.registerDraft;
      var errors2 = validateStep(draft2, 3);
      draft2.errors = errors2;
      if (Object.keys(errors2).length) return render();
      return completeRegistration();
    }
  }

  function bindDraftField(key, value) {
    state.registerDraft[key] = value;
  }

  function handleChangeOrInput(e) {
    var target = e.target;

    if (target.id === 'demo-user-select') {
      state.currentUserId = target.value || null;
      if (state.view === 'register') state.view = 'catalog';
      return render();
    }

    if (target.dataset.action === 'filter-city') { state.catalogFilters.city = target.value; return render(); }
    if (target.dataset.action === 'filter-type') { state.catalogFilters.bikeType = target.value; return render(); }
    if (target.dataset.action === 'filter-sort') { state.catalogFilters.sort = target.value; return render(); }

    if (target.dataset.profileBind) {
      var user = getCurrentUser();
      if (!user) return;
      var pkey = target.dataset.profileBind;
      user[pkey] = target.type === 'checkbox' ? target.checked : target.value;
      return render();
    }

    if (!state.registerDraft) return;
    var draft = state.registerDraft;

    if (target.dataset.bind) {
      var key = target.dataset.bind;
      bindDraftField(key, target.type === 'checkbox' ? target.checked : target.value);
      if (draft.errors && draft.errors[key]) render();
      return;
    }

    if (target.dataset.bindPayment) {
      var pmKey = target.dataset.bindPayment;
      var pos = draft.paymentMethods.indexOf(pmKey);
      if (target.checked && pos === -1) draft.paymentMethods.push(pmKey);
      if (!target.checked && pos !== -1) draft.paymentMethods.splice(pos, 1);
      if (draft.errors && draft.errors.paymentMethods) render();
      return;
    }

    if (target.dataset.role === 'owner-photo' && target.files[0]) {
      var f1 = target.files[0];
      fileToDataUrl(f1).then(function (dataUrl) {
        draft.ownerPhotoDataUrl = dataUrl;
        draft.ownerPhotoName = f1.name;
        render();
      });
      return;
    }

    if (target.dataset.role === 'bike-passport' && target.files[0]) {
      var f2 = target.files[0];
      draft.bikePassportIsPdf = f2.type === 'application/pdf';
      fileToDataUrl(f2).then(function (dataUrl) {
        draft.bikePassportDataUrl = dataUrl;
        draft.bikePassportName = f2.name;
        render();
      });
      return;
    }

    if (target.dataset.role === 'bike-photos' && target.files.length) {
      Promise.all(Array.prototype.slice.call(target.files).map(fileToDataUrl)).then(function (urls) {
        draft.photos = draft.photos.concat(urls).slice(0, 8);
        render();
      });
      return;
    }
  }

  document.addEventListener('click', handleClick);
  document.addEventListener('change', handleChangeOrInput);
  document.addEventListener('input', function (e) {
    if (e.target.tagName === 'TEXTAREA' || (e.target.tagName === 'INPUT' && (e.target.type === 'text' || e.target.type === 'tel' || e.target.type === 'email' || e.target.type === 'number'))) {
      handleChangeOrInput(e);
    }
  });

  seedDemoData();
  render();
})();
