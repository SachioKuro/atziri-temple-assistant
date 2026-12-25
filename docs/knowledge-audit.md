# Knowledge Audit — Atziri Temple Assistant

**Дата аудита:** 2026-12-06  
**Базовая версия данных:** Path of Exile 2 Early Access **0.5.5** (client build 0.5.5.5)  
**Объект аудита:** `Atziri_Temple_Assistant_knowledge/knowledge/*` + внешние источники (см. §2)  
**Статус:** этап 0 завершён. Критических противоречий, блокирующих этап 1 (интерфейс/редактор), нет. Есть противоречия, влияющие на этапы 2–3 — для них зафиксированы консервативные интерпретации (§6).

> ⚠️ **Срок годности.** Любое правило ниже может измениться с патчем. Для непроверенной версии игры приложение показывает предупреждение и не называет рекомендации «авторитетными» (тест 20).
>
> ✅ **Сверка с PoE2 1.0 (2026-12-21).** Релиз — 2026-12-11.
> * **Игровые файлы.** ExileDB перешла на игровые файлы 1.0 (S1). Наш снимок 0.5.5 сравнён с ней построчно: комнаты, тиры, эффекты, апгрейды, конверсии, медальоны, особые комнаты. Отличия:
>   * уже покрытые errata DATA-1, DATA-2 и DATA-7;
>   * представление (формулировки медальонов, «Converts» со стороны конвертера);
>   * одна строка Corruption Chamber, которой не было в нашей шпаргалке. Она есть и в данных 0.5.x → DATA-8.
> * **Патчноуты.** Официальные патчноуты 1.0.0 – 1.0.0c Hotfix 5 (S13, 20 постов) механику храма не меняют. Там только:
>   * исправления дверей;
>   * Temple Tablets теперь падают со стражей Ancient Beacon;
>   * очки атласа за league pinnacle bosses: 6 → 3.
> * **Итог:** правила считаются проверенными для 1.0 (`CHECKED_VERSIONS`).

---

## 1. Шкала уверенности

| Уровень | Значение | Как используется движком |
|---|---|---|
| **A** | Данные из game files (ExileDB / PoE2DB), согласованы между источниками, или видны на внутриигровом скриншоте | Полностью |
| **B** | Механика задокументирована на PoE2 Wiki и согласуется минимум с одним независимым источником, противоречий нет | Полностью, со ссылкой на источник |
| **C** | Один community-источник, реализация чужого планировщика, или поведение зависит от порядка действий | Только консервативно: может **запретить** ход или **понизить** уверенность, но никогда не создаёт выгоду в оценке |
| **D** | Источники противоречат друг другу или правило неизвестно | Не используется для выбора рекомендации; показывается как предупреждение / «возможно» |

**Принцип «двух миров».** Там, где правило C/D допускает несколько трактовок, движок вычисляет состояние дважды:
* **строгий мир** (strict) — применяются все возможные запреты и только подтверждённые эффекты;
* **мягкий мир** (lenient) — применяются все возможные разрешения и эффекты.

Рекомендация строится по строгому миру. Разница между мирами показывается пользователю как «возможный бонус» или «риск». Так программа никогда не выдаёт сомнительный вывод за точный.

---

## 2. Источники

| ID | Источник | Что дал | Примечание |
|---|---|---|---|
| S1 | ExileDB — Vaal Temple Cheat Sheet, https://exiledb.com/tools/temple | Комнаты, тиры, эффекты, upgraded by / converts, медальоны, temple level | Game files 0.5.5 (build 0.5.5.5). Основа `rooms.json`. С 2026-12 — game files 1.0; сверка 2026-12-21: отличий по механике нет, кроме DATA-8 |
| S2 | ExileDB — Vaal Temple Planner, https://exiledb.com/tools/temple/planner | Правила сетки, связей, питания | Сам указывает: правила сетки — из community; «Path shapes and placement order aren't enforced» |
| S3 | PoE2 Wiki — Atziri's Temple (oldid 131951, ред. 2026-06-30) | Размещение карт, Path, Generator, Architect, Restricted rooms, таблица взаимодействий, дестабилизация, история патчей | Живой сайт закрыт Anubis-защитой; прочитан через web.archive.org. Страница помечена «needs update for 0.5.0» |
| S4 | PoE2DB — Atziri's Temple, https://poe2db.tw/us/Atziris_Temple | Таблица Upgrades с капами «xN», «Requires N Generator», содержимое комнат (верстаки, валюта) | Game data |
| S5 | PoE2DB — Room Upgrades, https://poe2db.tw/us/Room_Upgrades | Flesh Surgeon / Thaumaturge = уровень соседа; определение Power | Game data + описание |
| S6 | Worst Guides Ever, PoE2 Atziri's Temple Guide 0.5.5 (2026-11-17) | Прогрессия Architect → RAC → Atziri, AL 75, 1 кристалл за комнату, стратегия | Гайд, не правила |
| S7 | Exile Codex — Diztoh «Vaal Temple Boss Rush» (2026-09-29) | Центральный коридор, «защитные» боковые комнаты без петель | Стратегия |
| S8 | Exile Codex — Masterer Mitch «Rush vs Full Temple» (видео 2026-06-30) | Rush-последовательность; фарм-цепочки, приоритет T3 | Стратегия |
| S9 | Maxroll — Vaal Temple Atziri Farming (Milkybk_, 0.5.5, 2026-09-14) + 2 внутриигровых скриншота консоли | Ориентация сетки, центральный путь из Path, 1-й/9-й столбцы под награды, % дестабилизации, валюта T3, порядок «дорога → Architect» (STRAT-BR-6) | Стратегия; скриншоты — источник уровня A для UI. Обновлён «for Patch 1.0» 2026-12-10. Сравнение с копией web.archive от 2026-11-11: текст стратегии не изменился, добавлены только Summary и рейтинги |
| S10 | Tetriszocker Atziri Temple Planner (исходный код страницы, режим «Ingame logic») | Карта допустимых соседей, блокировки повторных связей, старт у Foyer | Автор явно пишет «no guarantees» и список known issues → уровень C |
| S11 | Knowledge pack (`rooms.json`, `mechanics-and-rules.md`, стратегии, схема, тест-план) | Стартовая база | Проверен построчно, найденные расхождения — §5 |
| S12 | Maxroll — Vaal Temple Basics (Strafeous, опубликован 2026-03-02, помечен **Archived**) | «Snake»: цепочка комнат с Juatalotli / Lock Medallion на конце, вся цепочка защищена от удаления | Эпоха 0.4. **Устарел**: с 0.5.0 «snake» не работает (DESTAB-2, S3, S6). Не используется |
| S13 | Официальные патчноуты PoE2 1.0.0 – 1.0.0c Hotfix 5 (pathofexile2.com, 2026-12-08 … 12-18, 20 постов) + пост разработчиков «What We Are Working On» (2026-12-16) | Изменений механики храма нет. Только: двери храма (нельзя пройти до завершения комнаты; блокировка как нарисовано); Temple Tablets со стражей Ancient Beacon; очки атласа за league pinnacle bosses 6 → 3; удалены Interludes. План (ещё не выпущен): переделать notable, открывающий Terraforming | Официальный |

---

## 3. Реестр правил

Каждое правило имеет ID — на него ссылаются код (`ruleRefs`), тесты и объяснения рекомендаций.

### 3.1 Сетка и специальные клетки

| ID | Правило (реализуемая интерпретация) | Источники | Ур. |
|---|---|---|---|
| GRID-1 | Сетка 9×9 | S1, S2, S3, S9-скриншот | A |
| GRID-2 | Foyer и Atziri's Chamber находятся **вне сетки**, напротив середин противоположных сторон | S2, S3, S9 | A |
| GRID-3 | Координаты движка: `x` 0..8 слева направо, `y` 0..8 сверху вниз; **Foyer = (4, 9)** (под клеткой (4,8)), **Atziri = (4, −1)** (над клеткой (4,0)). N = к Atziri, S = к Foyer | Решение проекта, согласовано с S9/S10 | — |
| GRID-4 | В игре сетка показана **ромбом**: Foyer слева-снизу, Atziri справа-сверху (= квадратная сетка, повёрнутая на 45° по часовой) | S9 (скриншоты), S10 | A |
| GRID-5 | Foyer функционально = 4-сторонний Path, неудаляем | S3 | B |
| GRID-6 | Atziri's Chamber соединяется с **любой** комнатой/Path в клетке (4,0) | S3 + патч 0.4.0d | B |
| GRID-7 | Architect's Chamber генерируется в случайной клетке («обычно в дальней половине»), после убийства Архитектора переносится. Позицию вводит пользователь — **оптимизатор её не угадывает** | S3, S6 | B |
| GRID-8 | Architect's Chamber соединяется с любой соседней комнатой | S3 (патч 0.4.0c) | B |

### 3.2 Карточки (Room Cards)

| ID | Правило | Источники | Ур. |
|---|---|---|---|
| CARD-1 | После активации консоли (6 кристаллов) выдаётся 6 Room Cards; неиспользованные сгорают | S3 | B |
| CARD-2 | «Примерно 50% карт — Path». **Не используется** как вероятность | S3 | C (инфо) |
| CARD-3 | На карточке показывается имя **T1-варианта** комнаты (напр. «Chamber of Souls» = Alchemy Lab, «Prosthetic Research» = Synthflesh Lab). Поиск в каталоге должен понимать оба имени | S9-скриншот | A |
| CARD-4 | Path-карты бывают 2-, 3- и 4-сторонние; ориентация фиксирована, повернуть нельзя | S3 | B |
| CARD-5 | Restricted Room Cards (награды консоли Xipocado) — отдельный пул; обычными картами не являются | S3, S6 | B |
| CARD-6 | Royal Access Chamber предлагается только если она ещё не размещена **и** temple area level ≥ 75 | S3, S6, S9 | B |
| CARD-7 | Хотя бы одну карту нужно разместить, чтобы запустить храм (обход Ctrl+ЛКМ) — поведение UI игры, не правило планировщика | S3 | B (инфо) |
| CARD-8 | Карта «Sacrifice Room» появляется при наличии Sacrificial Chamber T1/T2 | S3 | C (вне MVP) |

### 3.3 Легальность размещения

| ID | Правило | Источники | Ур. |
|---|---|---|---|
| PLACE-1 | Ставить можно только в пустую клетку внутри сетки | все планировщики | B |
| PLACE-2 | **Path:** хотя бы один *выход новой плитки* должен смотреть на соседний Path (или Foyer). Выходы соседа совпадать не обязаны | S3 | B |
| PLACE-2u | Считается ли выход, направленный на *не-Path* (комнату, Architect, Atziri) — **неизвестно**. Строгий мир: нет | — | D |
| PLACE-3 | **Комната** (кроме Generator): клетка должна граничить с Path/Foyer **или** с комнатой, с которой у неё есть взаимодействие (апгрейд/конверсия) | S3, S10 | B |
| PLACE-4 | **Generator:** должен граничить с Path, *выход которого направлен на Generator* | S3 | B |
| PLACE-4u | Можно ли ставить Generator только рядом с Thaumaturge / Sacrificial Chamber (без Path) — неизвестно. Строгий мир: нет | S3 vs S10 | D |
| PLACE-5 | Не более **1 Sacrificial Chamber** и **1 Royal Access Chamber** в храме | S3, S10 | B |
| PLACE-6 | **Spymaster нельзя** ставить рядом с Garrison, который соединён с Commander | S3, S10 | B |
| PLACE-6u | Более широкий запрет «Spymaster в цепочке, где есть Commander» — формулировка неточная | S3, S10 (known issue) | D |
| PLACE-7 | Restricted rooms ставятся **только на клетки, предложенные консолью Xipocado** («обычно по внешнему краю»; по S9 — 1-й и 9-й столбцы). Пользователь отмечает эти слоты; движок их не придумывает | S3, S6, S9 | B |
| PLACE-8 | Можно ли ставить рядом со структурой, **не связанной** с Foyer — неизвестно. Строгий мир: якорь обязан быть связан с Foyer | — | D |
| PLACE-9 | Легальность проверяется **на каждом шаге** по текущему состоянию (а не по финальной раскладке) | S2 (сам не проверяет), S3 | B |

### 3.4 Соединения (граф)

| ID | Правило | Источники | Ур. |
|---|---|---|---|
| CONN-1 | Соседние **Path–Path** соединены всегда (после размещения Path автоматически создаёт выходы ко всем соседям) | S3 (с иллюстрацией), S2 («paths linking to every neighbour») | B |
| CONN-2 | **Path–комната** соединены всегда, независимо от выходов Path — **кроме Generator** | S3 | B |
| CONN-3 | **Path–Generator** соединены только если выход Path направлен на Generator | S3 | B |
| CONN-4 | **Комната–комната** соединены только если у пары есть взаимодействие (апгрейд или конверсия) | S2, S3, S4 | B |
| CONN-5 | Generator соединяется с комнатами только через Thaumaturge и Sacrificial Chamber (свои апгрейдеры) | S3 | B |
| CONN-6 | **Legion Barracks никогда не соединяется с Commander** (связь рвётся при конверсии) | S3, S10 | B |
| CONN-7 | Второй апгрейдер того же типа сверх капа (напр. 2-й Armoury к одному Garrison) **не соединяется** | S10 | C |
| CONN-8 | Для соединения с обычными комнатами прочим Restricted rooms и Treasure Vault нужен Path | S1 (нет связей), S10 | B |
| CONN-8a | К Royal Access Chamber может вести обычная комната, кроме Generator и Treasure Vault. Перед тратой Uromoti проверьте связь в игре. | [Опыт игроков](https://www.reddit.com/r/PathOfExile2/comments/1u3wbgs/) | C |
| CONN-9 | Комната «активна», только если связана с Foyer цепочкой соединений | S2, S3 (игра помечает unreachable) | B |
| CONN-10 | Комнаты проходимы: маршрут Foyer → Atziri может идти через комнату (двери закрыты, пока комната не пройдена) | S3 | B |

### 3.5 Тиры

| ID | Правило | Источники | Ур. |
|---|---|---|---|
| TIER-1 | Максимум T3; T4 только с атлас-нотаблом **Transcendent Progress** | S1, S3, S6 | A |
| TIER-2 | Базовый тир 1; **Legion Barracks и Transcendent Barracks стартуют с T2** | S1, S3, S4 | A |
| TIER-3 | Стандарт: каждый *тип* апгрейдера среди соединённых соседей даёт +1; количество одного типа ограничено капом (по умолчанию ×1) | S4 (нотация «xN»), S3, S10 | B |
| TIER-4 | **Alchemy Lab ← Thaumaturge ×2**: 1 Thaumaturge → T2, 2 → T3 | S3 («Thaumaturge, Thaumaturge x2»), S4 («Thaumaturgex2»), S10; S1 «up to 2» | B |
| TIER-5 | **Commander**: тир = число соединённых соседних Garrison + Transcendent Barracks, ограниченное 1..3 (0–1 → T1, 2 → T2, ≥3 → T3). T4 соседями не достигается | S1 («up to 3»), S2 («Commander's tier being its Garrisons»), S3, S4 («x3»), S10 | B |
| TIER-6 | **Thaumaturge**: тир = max(1, тир соседнего Sacrificial Chamber) (SC T1 → нет апгрейда, T2 → +1, T3 → +2) | S5, S3 | B |
| TIER-7 | **Flesh Surgeon**: тир = max(1, тир соседнего Synthflesh Lab) | S5, S3, S11 | B |
| TIER-8 | **Sacrificial Chamber**: апгрейд только жертвоприношением комнат (до T3) — вводится пользователем | S3 | B |
| TIER-9 | **Spymaster**: апгрейд только «убийством» другого Spymaster (до T3) — вводится пользователем | S3, S4 | B |
| TIER-10 | Garrison ← Commander, Armoury; Armoury ← Smithy, Alchemy Lab; Smithy ← Golem Works (+питание); Generator ← Thaumaturge, Sacrificial Chamber; Synthflesh Lab ← Flesh Surgeon (+питание); Corruption Chamber ← Thaumaturge, Sacrificial Chamber | S1, S3, S4 | A |
| TIER-11 | Legion Barracks ← Armoury | S1, S3, S4 | A |
| TIER-11u | Legion Barracks ← Spymaster: S1/S4 «да», S3 «не апгрейдится Spymaster'ом». Строгий мир: не считается | S1/S4 vs S3 | D |
| TIER-12 | Transcendent Barracks ← питание (+1, кап 1) | S1, S4 | A |
| TIER-12u | Transcendent Barracks ← Synthflesh Lab: S1/S4 «да», S3 «нет; для T3 нужен медальон». Строгий мир: не считается | S1/S4 vs S3 | D |
| TIER-13 | Treasure Vault, Architect's Chamber, Atziri's Chamber и все Restricted rooms — один тир, без апгрейдов | S1, S4 | A |
| TIER-14 | Quipolatl's Medallion: +1 тир, не стакается (1 медальон на комнату). Кап: S3 «до 3»; с Transcendent Progress — неизвестно | S1, S3 | C |
| TIER-15 | Тиры пересчитываются по текущей раскладке (после удаления соседа тир падает) | S2 | B |

### 3.6 Конверсии

| ID | Правило | Источники | Ур. |
|---|---|---|---|
| CONV-1 | Garrison + соседний **Spymaster** → **Legion Barracks** (T2) — в обе стороны (кто бы ни ставился вторым) | S1, S3, S4 | A |
| CONV-2 | Garrison + соседний **Synthflesh Lab** → **Transcendent Barracks** (T2) | S1, S3, S4 | A |
| CONV-3 | Legion Barracks + соседний Synthflesh Lab → Transcendent Barracks | S1, S4 | A |
| CONV-4 | Конверсия блокируется, если Garrison уже связан с «конфликтующей» комнатой (Commander для Spymaster; Armoury для Synthflesh) — порядок-зависимо | S3 (Commander), S10 | C |
| CONV-5 | Остаётся ли конверсия после удаления конвертера — неизвестно. Строгий мир: результат конверсии хранится как есть (так его видит игрок) | — | D |

### 3.7 Питание (Generator / Power)

| ID | Правило | Источники | Ур. |
|---|---|---|---|
| POWER-1 | Generator питает связанные Path; запитанный Path питает соседние комнаты | S1, S2, S4, S5 | A |
| POWER-2 | Питание принимают: **Smithy (кап 1), Synthflesh Lab (1), Transcendent Barracks (1), Golem Works (2)**; каждый Generator считается один раз | S1, S4 | A |
| POWER-3 | Дальность: T1 = 3, T2 = 4, T3 = 5 | S3, S2 (2+tier), S10 | B |
| POWER-3u | Дальность T4: S3 = 5, S2 (формула 2+tier) = 6. Строгий мир: 5 | S2 vs S3 | D |
| POWER-4 | Счёт дистанции: S2 «2+tier **path-клеток**» (комната = +1 шаг сверху) vs S3 «общая дистанция N **комнат**» (комната входит в N). Строгий мир: комната в пределах N шагов | S2 vs S3 | D |
| POWER-5 | Питание идёт **только по Path**; блокируется непитаемыми комнатами; **не проходит сквозь** питаемые комнаты | S3 | B |
| POWER-6 | Первый Path должен иметь выход, направленный на Generator | S3 | B |
| POWER-7 | Распространение Path→Path / Path→комната: по авто-соединениям или только по *нарисованным* выходам («blocked by walls without exits»). Строгий мир: только нарисованные выходы с обеих сторон | S3 (двусмысленно) | D |
| POWER-8 | Проходит ли питание через Foyer — неизвестно. Строгий мир: нет | — | D |

### 3.8 Прогрессия (Boss Rush)

| ID | Правило | Источники | Ур. |
|---|---|---|---|
| PROG-1 | Убийство Xipocado (Architect) открывает консоль Xipocado: выбор Restricted Room Cards; RAC — если AL ≥ 75 и RAC ещё не стоит | S3, S6, S9 | B |
| PROG-2 | RAC нужно **связать с Foyer** и **завершить**; это открывает дверь к Atziri | S3, S4, S6 | B |
| PROG-3 | Для ритуала RAC **Atziri's Chamber должна быть связана с входом** | S3 | B |
| PROG-4 | Restricted rooms, которые стали **доступны**, всегда дестабилизируются при выходе из храма → RAC выгодно соединять в том же заходе, где идёшь на Atziri | S3 (патч 0.5.0) | B |
| PROG-5 | Минимум 2 храма до Atziri: (1) Architect + получение RAC, (2) соединение RAC и Atziri, бой | S9, S6 | B |
| PROG-6 | Area level храма зависит от уровня карт, где добыты кристаллы (с 0.5.0) | S3, S6 | B (инфо) |
| PROG-7 | Повторное убийство Architect при уже имеющемся ключе вызывает лишнюю дестабилизацию | S7 | C (стратегия) |
| PROG-8 | **Цикл.** Каждый бой с Atziri требует новой RAC: подключённая сгорает при выходе (PROG-4; в игровых данных RAC — «Room Destabilises once accessible», S1), а новую даёт только новое убийство Architect (PROG-1, CARD-6). Его комната к этому времени уже переехала (GRID-7). С сохранённой дорогой бой выходит каждый второй забег | PROG-1/4, CARD-6, GRID-7; S9 («almost guarantee the encounter every other Temple run», «Repeat this process»), S6 («rebuild the road, and repeat the cycle») | B |

### 3.9 Дестабилизация

| ID | Правило | Источники | Ур. |
|---|---|---|---|
| DESTAB-1 | Закрытие храма удаляет ≈10% комнат; после Architect/Atziri — значительно больше (≈30%) | S3, S9 | B |
| DESTAB-2 | Комната, которую надо удалить, но у которой есть другие связи, превращается в простой Path (с 0.5.0; «snake» больше не работает — описание snake в S12 устарело) | S3, S6 | B |
| DESTAB-3 | Выбор удаляемых комнат случаен; «loose» комнаты уязвимее | S3 | C |
| DESTAB-4 | Никакая комната не гарантированно защищена | S11, S6 | B |
| DESTAB-5 | Diminishing returns: начиная с 4-й копии одного типа комнаты эффект ×0.9^(n−3), сначала ослабляются младшие тиры | S3 (патч 0.4.0c hotfix 13) | B |

### 3.10 Медальоны

Эффекты — по S1. Моделируются Quipolatl (+1 тир, флаг на клетке) и Uromoti (панель Medallions, MED-1). У Uromoti на медальоне иконка его комнаты (PoE2DB, патч 0.4.0c: «Added room type icons to bonus room Medallions»; сверено с захватом пользователя: Guardhouse, Dynamo, Spymaster's Study).

| Медальон | Эффект | Ур. | В движке |
|---|---|---|---|
| Quipolatl | +1 тир, не стакается | A (эффект) / C (кап) | Флаг клетки (TIER-14) |
| Juatalotli | «Предотвратить следующую дестабилизацию» | **D**: противоречит заметке 0.5.0 «больше нельзя защитить комнату» (S6), но S3/S9 описывают защиту. В 1.0 текст тот же («Use to prevent the next Destabilisation of a Room», S1), S9 (1.0) советует им беречь T3-комнаты. Видимо, 0.5.0 убрал только постоянную блокировку времён 0.4 (S12). До проверки в игре — D | Не используется |
| Hayoxi | Реролл Restricted Room | A | Инфо |
| Uromoti | Добавить названную комнату | A (эффект) / C (размещение) | **MED-1**: ставится как Room Card своей комнаты (`uromoti:<roomId>`); то, что правила размещения те же, что у карты, — допущение, в UI «unverified» |
| Estazunti | Доп. Restricted Room Card после Architect | A | Инфо |
| Puhuarte | Реролл обычных карт (не Restricted) | A | Инфо |
| Zantipi | +1 случайный модификатор вейстоуна храму (≤ 8, −1 за 10 храмов) | A | Инфо |

### 3.11 Стратегические эвристики (НЕ правила игры)

| ID | Эвристика | Источник | Ур. |
|---|---|---|---|
| STRAT-BR-1 | Центральный коридор Foyer → Atziri (столбец x = 4) из одних Path | S9, S7 | C |
| STRAT-BR-2 | Боковые одиночные комнаты как «буфер» дестабилизации; **не создавать петель** | S7, S9 | C |
| STRAT-BR-3 | RAC — как можно ближе и к маршруту, и к Atziri | S7, S8 | C |
| STRAT-BR-4 | Не ставить Commander/Garrison на основной маршрут — они усиливают монстров | S6 | C |
| STRAT-BR-5 | Заполнить 1-й и 9-й столбцы наградными комнатами, чтобы сузить зону переноса Architect | S9 | C |
| STRAT-BR-6 | **Сначала дорога к Atziri, потом Architect.** Не убивать его, пока дорога не построена, если он не стоит на ней: его смерть дестабилизирует ≈30% вместо ≈10% (DESTAB-1), а комната переезжает (GRID-7). Затем цикл: забег на Architect → забег на RAC + Atziri | S9 («Do not fight the Architect while building the initial path to Atziri unless he is in the way»), S11 (приоритеты 1 → 2) | C |
| STRAT-BR-7 | Лишние комнаты ставить «в конец дороги», чтобы защитить её от дестабилизации | S9 | C, не моделируется: формулировка неоднозначна |
| STRAT-F-1 | Цепочки взаимно усиливающих комнат; приоритет T3 для валютных комнат (Smithy, Corruption, Thaumaturge, Alchemy, Sacrificial, Golem Works) | S8, S9, S6 | C |
| STRAT-F-2 | Generator — только если питание даёт измеримый тир | S11 | C |
| STRAT-F-3 | «Соседние ряды дестабилизируются чаще» | S8 | D |

### 3.12 Содержимое комнат (для прозрачной оценки Farming)

Не цены, а *что комната даёт*. Источники: S3, S4, S9.

| Комната | Что даёт (по тирам) |
|---|---|
| Smithy | T1 Forging Workbench (качество); T2 Forging Mechanism (Augment-сокет); T3+ Masterwork Forge (Infusers); T4 доп. Infusers с босса |
| Thaumaturge | T1 Gemcutting Workbench; T2 Gemcutting Mechanism; T3+ Gem Corrupter (Crystallised Corruption); усиливает Corruption/Treasure/Sacrificial |
| Corruption Chamber | T1–2 Corruption Altar (Vaal Orb); T3+ Corruption Instiller (Architect's Orb) |
| Alchemy Lab | Soul Core cache; T3+ Soul Core Infuser (Core Destabiliser), +50/60% золота; T4 доп. Soul Cores |
| Sacrificial Chamber | Уникальный предмет (все тиры); T3+ Morphology Mechanism (Vaal Cultivation Orb) |
| Flesh Surgeon | T3+ Transcension Device (модификация конечности; T4 — дважды) |
| Armoury | Экипировка; T3+ редкая экипировка |
| Garrison / Commander / Generator | Могут содержать Regal / Alchemy / Exalted Workbench |
| Synthflesh Lab | +% опыта на весь храм |
| Treasure Vault | Сундуки «по окружающим комнатам», +25% rarity |
| Golem Works / Spymaster / Thaumaturge | Усилители модификаторов других комнат (см. DATA-3) |
| Restricted vaults | Currency, Lineage Gem, Augments (руны), Tablets, Uniques, Extraction, Terraforming |

---

## 4. Исправления данных (errata к `rooms.json`)

`rooms.json` копируется в приложение **без изменений**; исправления применяются кодом (`src/data/errata.ts`) с указанием источника, чтобы след аудита был виден.

| ID | Поле | Было (knowledge) | Стало | Источник |
|---|---|---|---|---|
| DATA-1 | `golem_works` T4 effect | «…Commanders, Armouries, and Legion Barracks» | «…Commanders, Armouries, **Smithies**, and Legion Barracks» | S1 |
| DATA-2 | `spymaster` T3/T4 `may_drop_medallions` | Juatalotli, **Quipolatl**, Uromoti, Puhuarte | Juatalotli, Uromoti, Puhuarte | S1, S4 |
| DATA-3 | Цели усилителей Golem Works / Spymaster | (как в S1) | Подтверждено S1: Golem Works → Garrison/Commander/Armoury/Smithy/Legion; Spymaster → Generator/Synthflesh/Flesh Surgeon/Transcendent/Alchemy. На S3 описания перепутаны — устарели после hotfix 13 (0.4.0c), который поменял их местами | S1, S3-история |
| DATA-4 | `alchemy_lab.upgrade_cap_from_thaumaturge: 2` | трактовалось как «максимум T2» | **кап = 2 Thaumaturge** (→ T3) | TIER-4 |
| DATA-5 | `thaumaturge.upgraded_by` | обычный +1 | спец-правило TIER-6 | S5, S3 |
| DATA-6 | Алиасы карточек | нет | имена T1 (+ Treasure Vault T1 = «Sealed Vault») | S4, S9 |
| DATA-8 | `corruption_chamber` эффекты всех тиров | T1–T2 без эффектов, T3–T4 только «additional Corrupted Abomination» | + «Rare Monsters have **10 / 25 / 35 / 40**% increased chance of Monster Modifiers» (T1–T4). В игровых данных стат был и раньше (PoE2DB показывает его сырым id `map rare monster modifiers chance %`, гайд эпохи 0.4 описывает эффект), но шпаргалка 0.5.5 не печатала для него текст. В Boss Rush даёт пометку «Tougher monsters» | S1 (игровые файлы 1.0, сверка 2026-12-21), S4 |
| DATA-7 | Имена и тексты T1 у Restricted-комнат и Architect's Chamber | тиров нет | имя тира I (Kishara's Vault, Vault of Reverence, Jiquani's Vault, Tablet Research Vault, Ancient Reliquary Vault) и эффекты (содержимое, «Room Destabilises once accessible»); названия карт не меняются. «Vault of Reverence» и «Ancient Reliquary Vault» подтверждены подсказками в игре (2026-12-06) | S4 |

---

## 5. Противоречия: knowledge pack ↔ внешние источники

| # | Утверждение в knowledge | Что говорят источники | Решение |
|---|---|---|---|
| K1 | `mechanics-and-rules.md`: «Path … connects only in its exit directions» | S3: после размещения Path соединяется со всеми соседями; ориентация важна только для легальности размещения и для Generator. S2: «paths linking to every neighbour» | **S3+S2** (CONN-1/2/3). Ориентация хранится и используется в PLACE-2, PLACE-4, POWER-6/7 |
| K2 | «Thaumaturge can upgrade Alchemy Lab only up to tier 2» | S3, S4, S10: 2 Thaumaturge → T3 | **×2 → T3** (TIER-4). Тест-план №8 переопределён |
| K3 | Thaumaturge upgraded_by Sacrificial как обычный +1 | S5, S3: тир = тир соседнего SC | Спец-правило TIER-6 |
| K4 | Commander — «preserve the special rule» без формулы | S3/S4/S1/S2/S10: тир = число Garrison/TB, кап 3 | TIER-5 |
| K5 | Transcendent Barracks upgraded_by Synthflesh | S3: не апгрейдится | Конфликт → TIER-12u (D) |
| K6 | Legion Barracks upgraded_by Spymaster | S3: не апгрейдится | Конфликт → TIER-11u (D) |
| K7 | Generator: «2 + tier path cells» | S3: T4 = 5, счёт «в комнатах» | POWER-3u, POWER-4 (D, два мира) |
| K8 | Golem Works T4 без «Smithies»; лишний Quipolatl у Spymaster T3/T4 | S1 | Errata DATA-1/2 |
| K9 | `corruption_chamber.availability = present_day` | S3 относит к «past-exclusive» | Метаданные для фильтра; оставлено по S1, отмечено |
| K10 | `sample-temple-state.json`: Foyer (4,−1), Atziri (4,9) | В игре Foyer «снизу» (слева-снизу в ромбе) | Конвенция GRID-3; импорт с Foyer сверху **зеркалится по вертикали** |
| K11 | Пропущено в knowledge | Исключение Generator (PLACE-4), Restricted-слоты (PLACE-7), уникальность SC/RAC (PLACE-5), запрет Spymaster (PLACE-6), LB↔Commander (CONN-6), RAC требует связанную Atziri (PROG-3), доступные Restricted сгорают при выходе (PROG-4), diminishing returns (DESTAB-5), T1-имена на картах (CARD-3) | Добавлено в реестр |
| K12 | Число Restricted-карт у Xipocado | S3: «6 случайных»; S6: «три + RAC» | Не влияет на планировщик (пользователь вводит то, что видит) |
| K13 | Juatalotli (уже отмечено в knowledge) | S3/S9 описывают защиту, S6 — противоречие с 0.5.0 | D, не используется |
| K14 | Efficient Arteries | S3: 15%, S6: 20% | Атлас-опция, вне MVP |

---

## 6. Неизвестные правила (что движок НЕ утверждает)

| ID | Вопрос | Поведение движка |
|---|---|---|
| U1 | Засчитывается ли выход новой Path, направленный на не-Path | Строго: нет (PLACE-2u) |
| U2 | Можно ли строить рядом с несвязанной структурой | Строго: якорь должен быть связан с Foyer (PLACE-8) |
| U3 | Точная дистанция питания, T4, нарисованные выходы vs авто-связи, Foyer | Два мира; «запитано» = только если запитано строго (POWER-3u/4/7/8) |
| U4 | Постоянство конверсий и порядок-зависимые блокировки | Хранится видимый игроку результат; конфликтные случаи помечаются (CONV-4/5) |
| U5 | Соединяется ли 2-й апгрейдер того же типа | Строго: нет (CONN-7) |
| U6 | Источники апгрейда LB/TB | Строго: не считаются (TIER-11u/12u); показывается диапазон тира |
| U7 | Алгоритм выбора комнат для дестабилизации, вероятности | Не моделируется; только эвристики с пометкой |
| U8 | Распределение карт | Не моделируется |
| U9 | Ставится ли Generator только рядом с Thaumaturge/Sacrificial | Строго: нет (PLACE-4u) |
| U10 | Кап Quipolatl при Transcendent Progress | Применяется общий кап (3 или 4), с пометкой C |
| U11 | Соединяются ли Foyer/Atziri с Generator в соседней клетке | Строго: нет |
| U12 | Можно ли обычными картами занимать клетки, помеченные как Restricted-слоты | Да (слот — свойство одной сессии консоли Xipocado), с предупреждением |
| U13 | Нужна ли связь с Foyer, чтобы сосед давал апгрейд | Тиры считаются по соседству независимо от связи с Foyer; ценность (этап 3) — только для активных комнат |
| U14 | Может ли комната крепиться только к Architect's Chamber | Строго: нет (только мягкий мир) |

**Область CONN-7.** Блокировка «второго апгрейдера» применяется только к парам, где её наблюдал S10: Garrison ← Armoury, Armoury ← Alchemy Lab, Corruption Chamber ← Thaumaturge, Legion Barracks ← Spymaster, Transcendent Barracks ← Synthflesh Lab. Для остальных пар связь есть, а вклад в тир ограничен капом (TIER-3).

---

## 7. Влияние на MVP

* **Этап 1 (интерфейс, ручной редактор):** не заблокирован. Ввод состояния отражает то, что игрок видит в игре; легальность при ручном переносе не навязывается, а показывается предупреждениями.
* **Этап 2 (rules engine):** реализуется с двумя мирами. Уровни A/B — основа; C/D — только запреты/предупреждения.
* **Этап 3 (оптимизатор):**
  * *Boss Rush* опирается в основном на PLACE-2, CONN-1/2, CONN-10, GRID-2/6, PROG-1..4 (уровни A/B) → рекомендации продления маршрута могут иметь уверенность **high**.
  * *Farming* зависит от тиров и питания, где есть D-правила → уверенность обычно **medium**; спорные бонусы показываются как «возможные», но не влияют на выбор.
* **Ценность ферма:** только прозрачная ординальная модель по содержимому комнат (§3.12) и весам пользователя; без цен и без «ожидаемого дохода».

---

## 8. Соответствие тест-плану (`mvp-test-plan.md`)

| № | Тест | Правила | Ожидание (после аудита) |
|---|---|---|---|
| 1 | Первый Path рядом с Foyer легален | PLACE-2, GRID-5 | Легален, если у плитки есть выход S (к Foyer) |
| 2 | Ориентация Path | PLACE-2, CONN-1 | **Переопределён:** ориентация решает *легальность* (выход к Path), а не будущую связь; после размещения связь со всеми соседями |
| 3 | Несвязанная с Foyer комната неактивна | CONN-9 | ✓ |
| 4 | Пара апгрейда связывается при соседстве | CONN-4 | ✓ |
| 5 | Garrison + Synthflesh → Transcendent Barracks | CONV-2 | ✓ (T2) |
| 6 | Garrison + Spymaster → Legion Barracks | CONV-1 | ✓ (T2) |
| 7 | Кап тира 3 / 4 с Transcendent Progress | TIER-1 | ✓ |
| 8 | Thaumaturge → Alchemy только до T2 | TIER-4 | **Переопределён:** 1 Thaumaturge → T2, 2 → T3 |
| 9 | Flesh Surgeon = макс. соседний Synthflesh | TIER-7 | ✓ |
| 10 | Generator питает только валидные Path в пределах дальности | POWER-* | ✓, в двух мирах |
| 11 | Golem Works: кап питания 2 | POWER-2 | ✓ |
| 12 | Удаление критического Path рвёт связность | CONN-9 | ✓ |
| 13 | Architect — ввод, не догадка | GRID-7 | ✓ |
| 14 | RAC не обычная карта | CARD-5, PLACE-7 | ✓ + только на Restricted-слоты |
| 15 | Boss Rush приоритизирует прогрессию | STRAT-BR, PROG | Этап 3 |
| 16 | Farming делает крюк только если ценность > стоимость+риск | §3.12 | Этап 3 |
| 17–19 | Скриншоты / единая схема / неизвестные имена | CARD-3 | Этап 5; №18–19 частично в этапе 1 (импорт JSON, алиасы) |
| 20 | Несовпадение патча → предупреждение | — | Этап 1 (баннер) |
| 21–24 | Качество рекомендаций | — | Этап 3 |

Дополнительные тесты из аудита: PLACE-4 (Generator), PLACE-5 (уникальность), PLACE-6 (Spymaster), PLACE-7 (Restricted-слоты), TIER-5 (Commander 2/3), TIER-6 (Thaumaturge = SC), CONN-6 (LB↔Commander), POWER-5 (питание не проходит сквозь комнаты), GRID-6 (Atziri), PROG-3.

Статус реализации: этап 2 — тесты 1–14 и 22; этап 3 — тесты 15, 16, 20, 21, 23, 24 (`tests/optimizer.test.ts`, `tests/routes.test.ts`). Все проходят. Тесты 17–19 (скриншоты) — этап 5; №19 для имён карт уже покрыт.

Модель ценности Farming из §3.12 реализована в `src/data/farmingValues.ts` (уровни 0–3 + веса профилей) и помечена в UI как эвристика: уверенность рекомендаций Farming — не выше «medium».

---

## 9. Что проверить в игре (превращает D-правила в подтверждённые)

Каждая проверка занимает одну попытку размещения на консоли. Результат → правка `src/data/interactions.ts` / `legality.ts` + тест.

| # | Действие на консоли | Что наблюдать | Закрывает |
|---|---|---|---|
| V1 | Path, у которого выход смотрит только на комнату (не на Path) | Подсвечивается ли клетка как доступная | PLACE-2u |
| V2 | Комната/Path рядом с несвязанным обломком храма | Разрешено ли размещение | PLACE-8 |
| V3 | Generator рядом с Thaumaturge, без Path | Разрешено ли размещение | PLACE-4u |
| V4 | Generator T1 → 3 Path по прямой → Smithy | Smithy получает тир от питания при 2 или при 3 Path? | POWER-4 |
| V5 | Path-цепочка, где соседние плитки не смотрят выходами друг на друга | Проходит ли питание | POWER-7 |
| V6 | Garrison рядом со Spymaster + второй Spymaster / Armoury | Тир Legion Barracks | TIER-11u |
| V7 | Garrison рядом с Synthflesh Lab | Тир Transcendent Barracks сразу после конверсии (II или III?) | TIER-12u |
| V8 | Второй Armoury рядом с тем же Garrison | Появляется ли связь (линия) | CONN-7 |
| V9 | Комната, касающаяся только Architect's Chamber | Разрешено ли размещение | U14 |
