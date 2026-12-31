// mind-os — js/demo.js: Demo vault shown on first launch.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// One person's ordinary projects: one is stalled (Trip) and one has no next step (Driving licence),
// so both warning signs of the map are visible right away
// Demo notes get believable "last edited" times so the map shows fresh, faded and stalled projects
function createDemoState(lang = 'en') {
  const state = createDemoStateRaw(lang);
  const day = 86400000;
  const ageDays = { 'd-trip': 11, 'd-licence': 3, 'd-site': 0.2, 'd-thesis': 1 };
  const byStatus = { work: 0.2, idea: 9, pause: 34, done: 21 };
  state.nodes.forEach((n, i) => {
    const age = ageDays[n.id] ?? (byStatus[n.status] ?? 2) + (i % 3) * 2;
    n.mtime = Date.now() - age * day;
  });
  return state;
}

function createDemoStateRaw(lang = 'en') {
  const mk = (id, name, status, ph, next, notes) => ({ id, name, status, ph, next, notes });
  if (lang === 'en') {
    return {
      demo: true,
      sel: 'd-site',
      nodes: [
        mk('d-site', 'Website redesign', 'work', 0.67,
          'Send the draft to Anna',
          '## Home page\n\n- [x] Collect references in [[Reading list]]\n- [x] New structure: three sections instead of seven\n- [ ] Send the draft to Anna\n- [ ] Rewrite the pricing page\n\n> Anna: keep it shorter, people only read the first screen.\n\nThe best parts go to [[Portfolio]] #work'),
        mk('d-thesis', 'Thesis', 'work', 0.9,
          'Rewrite the introduction, one page',
          '## Chapters\n\n- [x] Interviews, 12 people\n- [x] Chapter 1\n- [ ] Rewrite the introduction, one page\n- [ ] Chapter 2: sources from [[Reading list]]\n\nProgress goes into the [[Weekly review]] #study'),
        mk('d-trip', 'Trip to Lisbon', 'work', 2.74,
          'Book the flights before prices go up',
          '## Plan\n\n- [x] Days off approved\n- [ ] Book the flights before prices go up\n- [ ] Flat in Graça, not the centre\n- [ ] Day trip to Sintra\n\nMoney: see [[Budget]]. #travel'),
        mk('d-licence', 'Driving licence', 'work', 1.59,
          '',
          '## So far\n\n- [x] Theory exam passed\n- [x] 14 of 20 lessons\n\nWhat now? Nothing is written here yet, so the star on the map is hollow.\n\nLessons are paid from [[Budget]].'),
        mk('d-budget', 'Budget', 'done', 0.42,
          '',
          '## This year\n\n- [x] Emergency fund\n- [x] Lessons for the [[Driving licence]]\n- [x] Set money aside for [[Trip to Lisbon]]'),
        mk('d-flat', 'Move to a new flat', 'done', 2.75,
          '',
          '## Done!\n\n- [x] Pack the books\n- [x] Change the address\n- [x] Give the keys back\n\nLeft over: [[Balcony garden]]'),
        mk('d-portfolio', 'Portfolio', 'idea', 1.09,
          'Pick three projects, not ten',
          '- [ ] Pick three projects, not ten\n- [ ] Case: [[Website redesign]]\n- [ ] Case: research from [[Thesis]]'),
        mk('d-podcast', 'Podcast', 'idea', -1.78,
          'Record one test episode',
          'A talk with people who changed their job after 30.\n\n- First guest: Anna from [[Website redesign]]\n- Questions can come from the [[Thesis]] interviews'),
        mk('d-spanish', 'Spanish course', 'pause', 0.42,
          'Come back after the thesis',
          'Stopped at lesson 9.\n\nBack to it when [[Thesis]] is handed in. #study'),
        mk('d-reading', 'Reading list', 'idea', 2.35,
          'Finish the book on interviews',
          '- The book on interviews, for [[Thesis]]\n- Ten home pages worth copying, for [[Website redesign]]\n- Two guides for [[Trip to Lisbon]]'),
        mk('d-garden', 'Balcony garden', 'idea', 2.88,
          'Measure the balcony',
          '- [ ] Measure the balcony\n- [ ] Tomatoes or herbs?\n\nIdea from [[Move to a new flat]].'),
        mk('d-review', 'Weekly review', 'done', -2.95,
          '',
          'Every Sunday, ten minutes:\n\n- What moved? [[Website redesign]], [[Thesis]]\n- What is stuck? [[Trip to Lisbon]]\n- Where is the next step missing? [[Driving licence]]')
      ],
      inbox: [
        { id: 'di-1', t: 'Ask Anna about the logo files' },
        { id: 'di-2', t: 'A gift for Dad, he mentioned a thermos' },
        { id: 'di-3', t: 'Is there a night train to Porto?' }
      ]
    };
  }
  return {
    demo: true,
    sel: 'd-site',
    nodes: [
      mk('d-site', 'Новый сайт', 'work', 0.67,
        'Отправить черновик Ане',
        '## Главная\n\n- [x] Собрать примеры в [[Что почитать]]\n- [x] Новая структура: три раздела вместо семи\n- [ ] Отправить черновик Ане\n- [ ] Переписать страницу с ценами\n\n> Аня: короче, дальше первого экрана никто не читает.\n\nЛучшее пойдёт в [[Портфолио]] #работа'),
      mk('d-thesis', 'Диплом', 'work', 0.9,
        'Переписать введение на одну страницу',
        '## Главы\n\n- [x] Интервью, 12 человек\n- [x] Глава 1\n- [ ] Переписать введение на одну страницу\n- [ ] Глава 2: источники из [[Что почитать]]\n\nЧто сделано, записываю в [[Обзор недели]] #учёба'),
      mk('d-trip', 'Поездка в Лиссабон', 'work', 2.74,
        'Купить билеты, пока не подорожали',
        '## План\n\n- [x] Отпуск согласован\n- [ ] Купить билеты, пока не подорожали\n- [ ] Квартира в Граса, не в центре\n- [ ] На день в Синтру\n\nДеньги: [[Бюджет]]. #поездки'),
      mk('d-licence', 'Права', 'work', 1.59,
        '',
        '## Что уже есть\n\n- [x] Теория сдана\n- [x] 14 занятий из 20\n\nА что дальше? Шаг не записан, поэтому звезда на карте пустая внутри.\n\nЗанятия оплачены из [[Бюджет]].'),
      mk('d-budget', 'Бюджет', 'done', 0.42,
        '',
        '## Этот год\n\n- [x] Подушка на чёрный день\n- [x] Занятия на [[Права]]\n- [x] Отложить на [[Поездка в Лиссабон]]'),
      mk('d-flat', 'Переезд', 'done', 2.75,
        '',
        '## Готово!\n\n- [x] Собрать книги\n- [x] Поменять адрес\n- [x] Вернуть ключи\n\nОсталось одно: [[Сад на балконе]]'),
      mk('d-portfolio', 'Портфолио', 'idea', 1.09,
        'Выбрать три работы, а не десять',
        '- [ ] Выбрать три работы, а не десять\n- [ ] Кейс: [[Новый сайт]]\n- [ ] Кейс: исследование из [[Диплом]]'),
      mk('d-podcast', 'Подкаст', 'idea', -1.78,
        'Записать пробный выпуск',
        'Разговоры с людьми, которые сменили работу после 30.\n\n- Первый гость: Аня из [[Новый сайт]]\n- Вопросы можно взять из интервью для [[Диплом]]'),
      mk('d-spanish', 'Курс испанского', 'pause', 0.42,
        'Вернуться после диплома',
        'Остановился на 9 уроке.\n\nПродолжу, когда сдам [[Диплом]]. #учёба'),
      mk('d-reading', 'Что почитать', 'idea', 2.35,
        'Дочитать книгу об интервью',
        '- Книга об интервью, для [[Диплом]]\n- Десять хороших главных страниц, для [[Новый сайт]]\n- Два путеводителя для [[Поездка в Лиссабон]]'),
      mk('d-garden', 'Сад на балконе', 'idea', 2.88,
        'Измерить балкон',
        '- [ ] Измерить балкон\n- [ ] Помидоры или зелень?\n\nИдея появилась после [[Переезд]].'),
      mk('d-review', 'Обзор недели', 'done', -2.95,
        '',
        'Каждое воскресенье, десять минут:\n\n- Что сдвинулось? [[Новый сайт]], [[Диплом]]\n- Что застряло? [[Поездка в Лиссабон]]\n- Где нет следующего шага? [[Права]]')
    ],
    inbox: [
      { id: 'di-1', t: 'Спросить у Ани файлы логотипа' },
      { id: 'di-2', t: 'Подарок папе: говорил про термос' },
      { id: 'di-3', t: 'Есть ли ночной поезд в Порту?' }
    ]
  };
}
