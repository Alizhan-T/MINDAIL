// mind-os — js/demo.js: Demo vault shown on first launch.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// Universal Demo Constellation (supports rich Markdown: headings, checklists, tags, [[links]])
// Demo notes get believable "last edited" times so the map shows fresh, faded and stalled projects
function createDemoState(lang = 'en') {
  const state = createDemoStateRaw(lang);
  const day = 86400000;
  const ageDays = { 'd-design': 11, 'd-goals': 3 };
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
      sel: 'd-focus',
      nodes: [
        mk('d-focus', 'Focus', 'work', -0.4,
          'Ship the top 2 priorities this week',
          '## Weekly Priorities\n\n- [x] 90-minute morning deep work block\n- [ ] Align roadmap with [[Goals]]\n- [ ] Log key tradeoffs in [[Decisions]]\n- [ ] Trim friction from [[System]]\n\n> Fewer parallel threads lead to faster clarity.\n\nSee also [[Journal]] #focus #weekly'
        ),
        mk('d-core', 'Knowledge Base', 'work', 1.85,
          'Connect recent reading notes to core topics',
          '## Vault Architecture\n\n- [x] Atomic notes inspired by [[Zettelkasten]]\n- [x] Live link graph and backlinks\n- [ ] Minimal templates in [[Checklists]]\n- [ ] Clean review loop in [[System]]\n\nVisual grammar lives in [[Design]]. #obsidian #pkm'
        ),
        mk('d-goals', 'Goals', 'work', -1.65,
          'Distill the quarter into three clear milestones',
          '## Quarterly Milestones\n\n- [ ] Launch core product\n- [ ] Consistent reading cadence from [[Library]]\n- [x] Weekly alignment with [[Focus]]\n- [ ] Filter choices through [[Principles]] and [[Decisions]]\n\n#goals'
        ),
        mk('d-decisions', 'Decisions', 'done', 0.42,
          'Keep a crisp log of key bets and hypotheses',
          '## Decision Log\n\n- Move fast on reversible choices\n- Stress-test irreversible bets with [[Principles]]\n- Selection criteria feeding [[Focus]]\n- Retrospectives in [[Journal]]'
        ),
        mk('d-design', 'Design', 'work', -2.45,
          'Refine monochrome typography and spacing rhythm',
          '## Visual Language\n\n- Pure black and white without visual noise\n- Color reserved strictly for semantic state\n- Hairline grids, light, and breathing room\n- Study [[References]] for [[Knowledge Base]] #design'
        ),
        mk('d-zk', 'Zettelkasten', 'done', 2.75,
          'One note per crisp, reusable idea',
          '## Core Rules\n\n- Link evergreen notes to [[Library]]\n- Distill raw captures from [[Journal]]\n- Anchor thinking in [[Principles]]\n- Foundation for [[Knowledge Base]]'
        ),
        mk('d-howto', 'Checklists', 'idea', 1.25,
          'Document repeatable workflows cleanly',
          '## Reusable Flows\n\n- [ ] 15-minute weekly review\n- [ ] Book distillation template for [[Library]]\n- [ ] Project kickoff in [[System]]\n- [ ] Local vault backup'
        ),
        mk('d-refs', 'References', 'idea', 3.02,
          'Curate timeless visual and structural examples',
          '- Swiss graphic design and Dieter Rams\n- Star charts and orbital diagrams\n- Composition notes for [[Design]]\n- Highlights pulled from [[Library]]'
        ),
        mk('d-lib', 'Library', 'pause', -0.95,
          'Capture 5 core takeaways from current book',
          '## Reading\n\n- Short distillations over raw summaries\n- Quotes linked straight into [[Zettelkasten]]\n- Ideas feeding [[Principles]] and [[Goals]]\n- Seasonal reading queue #reading'
        ),
        mk('d-journal', 'Journal', 'idea', 0.98,
          'Three honest lines each evening, zero fluff',
          '## Evening Check-In\n\n- What actually moved forward today\n- One evergreen insight for [[Zettelkasten]]\n- Energy check against [[Focus]]\n- Lessons for [[Decisions]]'
        ),
        mk('d-princ', 'Principles', 'done', -2.02,
          'Review before every planning cycle',
          '> Clarity beats note volume every time.\n\n- Fewer tools, deeper focus\n- Structure first, polish second\n- Guardrails for [[Decisions]] and [[Goals]]\n- Backbone of [[System]]'
        ),
        mk('d-sys', 'System', 'idea', -2.95,
          'Keep weekly review under 10 minutes',
          '- [ ] Process inbox to zero\n- [ ] Audit active nodes in [[Focus]]\n- [ ] Archive completed work into [[Knowledge Base]]\n- [ ] Sync with [[Principles]] and [[Checklists]]'
        )
      ],
      inbox: [
        { id: 'di-1', t: 'Draft a 10-minute weekly review template' },
        { id: 'di-2', t: 'Capture top 3 ideas from this week' },
        { id: 'di-3', t: 'Prune bookmarks down to the essential 10' },
        { id: 'di-4', t: 'Connect book highlights with quarterly goals' }
      ]
    };
  }
  return {
    demo: true,
    sel: 'd-focus',
    nodes: [
      mk('d-focus', 'Фокус', 'work', -0.4,
        'Завершить 2 главных приоритета этой недели',
        '## Приоритеты недели\n\n- [x] Утренний слот глубокой работы 90 минут\n- [ ] Сверить план с [[Цели]]\n- [ ] Зафиксировать ключевые [[Решения]]\n- [ ] Убрать лишнее из [[Система]]\n\n> Меньше параллельных задач — выше скорость результата.\n\nСм. также [[Дневник]] #фокус #неделя'
      ),
      mk('d-core', 'База знаний', 'work', 1.85,
        'Связать новые конспекты с ключевыми темами',
        '## Архитектура хранилища\n\n- [x] Атомарные заметки в стиле [[Zettelkasten]]\n- [x] Граф связей и обратные ссылки\n- [ ] Минималистичные шаблоны в [[Чек-листы]]\n- [ ] Общая структура для [[Система]]\n\nВизуальный стиль описан в [[Дизайн]]. #obsidian #pkm'
      ),
      mk('d-goals', 'Цели', 'work', -1.65,
        'Свести квартал к трём измеримым ориентирам',
        '## Ориентиры квартала\n\n- [ ] Запуск основного продукта\n- [ ] Регулярное чтение из [[Библиотека]]\n- [x] Еженедельная проверка [[Фокус]]\n- [ ] Сверка с [[Принципы]] и [[Решения]]\n\n#goals'
      ),
      mk('d-decisions', 'Решения', 'done', 0.42,
        'Вести журнал развилок и гипотез',
        '## Лог решений\n\n- Обратимые решения принимаем быстро\n- Необратимые проверяем через [[Принципы]]\n- Критерии отбора задач для [[Фокус]]\n- Разбор результатов в [[Дневник]]'
      ),
      mk('d-design', 'Дизайн', 'work', -2.45,
        'Собрать чистую чёрно-белую типографику',
        '## Визуальный язык\n\n- Строгий монохром без визуального шума\n- Цвет только как смысловой сигнал статуса\n- Пространство, тонкие линии и ритм\n- Примеры из [[Референсы]] для [[База знаний]] #design'
      ),
      mk('d-zk', 'Zettelkasten', 'done', 2.75,
        'Одна заметка — одна законченная мысль',
        '## Правила метода\n\n- Связывать новые идеи с [[Библиотека]]\n- Перерабатывать черновики из [[Дневник]]\n- Выстраивать фундамент [[Принципы]]\n- Ядро для [[База знаний]]'
      ),
      mk('d-howto', 'Чек-листы', 'idea', 1.25,
        'Описать повторяемые рабочие процессы',
        '## Рабочие шаблоны\n\n- [ ] Еженедельный обзор за 15 минут\n- [ ] Разбор книги для [[Библиотека]]\n- [ ] Запуск нового проекта в [[Система]]\n- [ ] Резервное копирование хранилища'
      ),
      mk('d-refs', 'Референсы', 'idea', 3.02,
        'Пополнять подборку сильных примеров',
        '- Швейцарская графика и минимализм\n- Астрономические карты и созвездия\n- Композиция для [[Дизайн]]\n- Заметки по книгам из [[Библиотека]]'
      ),
      mk('d-lib', 'Библиотека', 'pause', -0.95,
        'Выписать 5 главных тезисов текущей книги',
        '## Чтение\n\n- Короткие выжимки вместо пересказа\n- Цитаты с привязкой к [[Zettelkasten]]\n- Мысли для [[Принципы]] и [[Цели]]\n- Список книг на сезон #reading'
      ),
      mk('d-journal', 'Дневник', 'idea', 0.98,
        'Три коротких факта вечера без воды',
        '## Вечерний чек-ин\n\n- Что реально сдвинулось сегодня\n- Одна новая мысль в [[Zettelkasten]]\n- Проверка ритма и [[Фокус]]\n- Выводы для [[Решения]]'
      ),
      mk('d-princ', 'Принципы', 'done', -2.02,
        'Перечитывать перед новым циклом планирования',
        '> Ясность важнее количества заметок.\n\n- Меньше инструментов — больше фокуса\n- Сначала структура, потом детали\n- Критерии выбора для [[Решения]] и [[Цели]]\n- Основа [[Система]]'
      ),
      mk('d-sys', 'Система', 'idea', -2.95,
        'Упростить еженедельный обзор до 10 минут',
        '- [ ] Разбор входящих до нуля\n- [ ] Ревизия активных узлов в [[Фокус]]\n- [ ] Архив завершённого в [[База знаний]]\n- [ ] Сверка с [[Принципы]] и [[Чек-листы]]'
      )
    ],
    inbox: [
      { id: 'di-1', t: 'Собрать шаблон еженедельного обзора' },
      { id: 'di-2', t: 'Зафиксировать 3 главные идеи недели' },
      { id: 'di-3', t: 'Разобрать закладки и оставить лучшие' },
      { id: 'di-4', t: 'Связать конспекты книг с целями' }
    ]
  };
}
