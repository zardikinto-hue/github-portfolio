(() => {
  'use strict';
  const search = document.querySelector('#tool-query');
  const category = document.querySelector('#tool-category');
  const entries = [...document.querySelectorAll('.tool-entry')];
  const status = document.querySelector('#tool-count');
  const empty = document.querySelector('#tool-empty');
  const russian = document.documentElement.lang === 'ru';
  const russianTerms = {
    'text-loom.html': 'сортировка дубликаты строки очистка список регистр текст',
    'tablecraft.html': 'дубликаты таблица таблицы очистка данные импорт экспорт',
    'diffdesk.html': 'снимки сравнение сравнить разница данные ключ',
    'epoch-desk.html': 'даты время времени часовые пояса конвертер timestamp',
    'contrast-bench.html': 'цвет цвета контраст доступность проверка',
    'scopepad.html': 'решение решения сравнение выбор критерии веса оценки',
    'brief-builder.html': 'бриф проект планирование задача идея',
    'statefold.html': 'состояния путь поток взаимодействие импорт бриф контракт',
    'pulse-queue-lab.html': 'очередь очереди повтор перемешивание избранное',
    'watch-policy-lab.html': 'политика расписание здоровье время задержки',
    'lab.html': 'сигнал волна форма графика',
    'tidepool.html': 'аквариум рыбы частицы кормление',
    'tone-lab.html': 'аудио звук синтез тембры частота удержание',
    'url-works.html': 'ссылки ссылка адрес разбор параметры запрос кодирование',
    'bytewise.html': 'размер файла скорость передачи трафик биты байты загрузка',
    'regex-lens.html': 'регулярные выражения шаблон совпадения захваты проверка',
    'line-patch.html': 'текст строки сравнение различия unified diff',
    'outline.html': 'оглавление содержание заголовки markdown ссылки якоря',
    'amortize.html': 'кредит ипотека платёж проценты график досрочное погашение',
    'split-ledger.html': 'счёт счет разделить разделение чаевые налог веса доля оплата',
    'daymark.html': 'рабочие дни календарь праздники даты срок выходные',
    'codepoint.html': 'кодировка юникод байты base64 hex текст utf-8 utf8',
    'netmask.html': 'ipv4 cidr подсеть подсети маска сети широковещательный адрес хосты диапазон',
    'radix.html': 'система счисления основания двоичная восьмеричная десятичная шестнадцатеричная перевод чисел bigint',
    'unitwise.html': 'единицы измерения конвертер длина масса температура площадь объём объем скорость',
    'clampcraft.html': 'css clamp адаптивный размер типографика шрифт масштаб отступы viewport fluid',
    'cronwell.html': 'расписание cron crontab повтор следующий запуск минута час день недели месяц',
    'hueboard.html': 'цвет палитра оттенки монохром монохромная hex контраст доступность css',
    'framefit.html': 'изображение картинка кадрирование обрезка размер позиция object-fit object-position',
    'statwell.html': 'статистика среднее медиана квартили размах стандартное отклонение дисперсия числа',
    'paperdesk.html': 'печать бумага формат лист размер поля масштаб страница печатная область',
    'jsondesk.html': 'json форматирование форматировать минификация минифицировать проверка синтаксис дублирующиеся ключи числа строки',
    'pixelpress.html': 'изображение картинки фото изменить размер изменение размера сжатие png jpeg webp качество пиксели',
    'setwise.html': 'сравнение список списки разница пересечение общие элементы дубликаты строки регистр пробелы',
    'subshift.html': 'субтитры субтитров сдвиг задержка синхронизация тайминг время секунды миллисекунды преобразование',
    'calforge.html': 'календарь календаря календарное событие события создать создание файл весь день целый день utc местное время описание место',
    'hashmark.html': 'контрольная сумма контрольные суммы отпечаток файла отпечатки файлов хеш хеширование',
    'headerwise.html': 'http заголовки заголовков заголовок запрос ответ дубликаты повторяющиеся скрыть маскировать токены секреты cookie authorization api key',
    'claimview.html': 'jwt токен jwt токена декодировать декодирование claims утверждения срок истечения expired aud iss подпись проверка',
    'policylens.html': 'csp content security policy политика безопасности директивы источники дубликаты unsafe-inline unsafe-eval wildcard data blob script-src default-src',
    'link-ledger.html': 'markdown links images reference references unresolved broken duplicate definitions inventory ссылки markdown разметка изображения определения ссылки неразрешенные повторы',
    'column-atlas.html': 'csv tsv table profile column survey missing empty unique duplicate rows infer types numeric ranges data quality профиль столбец столбца столбцов таблица профилирование пустые пропуски уникальные повторы типы диапазон качества данных',
    'pointer-studio.html': 'json pointer rfc6901 path segment escape resolve navigate inspect node shape json pointer путь указатель сегмент экранирование найти узел форма json ключ массив индекс',
    'cookie-lens.html': 'cookie set-cookie secure samesite same-site partitioned max-age expires attributes flags header cookie заголовок заголовки атрибуты флаги secure samesite partitioned срок cookie',
    'header-diff.html': 'header compare comparison added removed changed unchanged duplicates occurrences field names diff заголовок сравнить сравнение добавленные удаленные измененные дубликаты поля имена',
    'semview.html': 'семантическая версия версии semver версия сравнение сравнить разбор проверить prerelease предварительный выпуск метаданные сборки строго строгий строгая строгие диапазоны префиксы реестр npm',
    'specwise.html': 'css селектор селекторы специфичность вес приоритет is not has where nth-child вложенность амперсанд каскад синтаксис несбалансированный',
  };
  if (russian) for (const entry of entries) {
    const link = entry.querySelector('h2 a');
    link.lang = 'en';
    entry.dataset.search += ` ${russianTerms[link.getAttribute('href')] || ''}`;
  }
  function render() {
    const query = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const entry of entries) {
      const text = `${entry.textContent} ${entry.dataset.search || ''}`.toLocaleLowerCase();
      const show = (category.value === 'all' || entry.dataset.kind === category.value) && query.every((word) => text.includes(word));
      entry.hidden = !show;
      if (show) count += 1;
    }
    status.textContent = russian ? `Найдено: ${count} из ${entries.length}.` : `Showing ${count} of ${entries.length}.`;
    empty.hidden = count > 0;
  }
  search.addEventListener('input', render);
  category.addEventListener('change', render);
  document.querySelector('#tool-clear').addEventListener('click', () => { search.value = ''; category.value = 'all'; render(); search.focus(); });
  render();
})();
