# Atziri Temple Assistant · Smithy edition

[Open this fork on GitHub Pages](https://sachiokuro.github.io/atziri-temple-assistant/). It adds **Farming → Smithy** and current-run Architect advice to [ex3ma1/atziri-temple-assistant](https://github.com/ex3ma1/atziri-temple-assistant).

## Should I kill the Architect this run?

In **Plan**, the top of the sidebar shows the Architect’s position, a recommendation and the reason. **Plan all** previews any change separately. Applying placements or importing an updated board recalculates the recommendation.

- **Boss Rush** recommends a kill when you still need Royal Access, the Architect is reachable, and the road to Atziri is complete or passes through him. Set **Temple & progression → Temple area level** to confirm the level 75 requirement.
- **Royal Access already earned** means you should skip him, including on the Atziri run. If the planned route crosses his room, check for a way around him. Start the next cycle only after leaving the temple.
- **Farming** recommends skipping him to protect your layout from extra destabilisation.

## Finishing a Boss Rush with Uromoti

The planner checks for a final room placement even with **0/6** cards. If a held Uromoti can finish the route, **Road to Atziri** shows the room and tile. Choose one option and check the connection in game before placing it. The Royal Access link from a regular room is based on [player reports](https://www.reddit.com/r/PathOfExile2/comments/1u3wbgs/). The room still needs its own valid placement next to a Path or compatible room.

**Plan all** tries hand cards first and can add one Uromoti as the last step. **Plan with Uromoti** previews that step when the hand is empty. The preview keeps your inventory intact. Confirming updates the planner and **Ctrl+Z** restores the whole plan, including the medallion. The planner saves Uromoti when a card can finish the route or when the room would only add padding.

## Running the fork

With Node.js 24 and npm installed, run the following commands and open the local address Vite prints.

```sh
git clone https://github.com/SachioKuro/atziri-temple-assistant.git
cd atziri-temple-assistant
npm ci
npm run dev
```

## Planning a Smithy farm

1. Paste a full Temple Console screenshot with **Ctrl+V**. Check any uncertain tiles, especially Path exits, and confirm the import.
2. Select **Farming → Smithy**. Check **Transcendent Progress** only if you have the Atlas notable. Without it, the model caps rooms at III.
3. Choose **Plan all** to preview card order and projected counts. **III+** includes IV. The numbers count only Smithies linked to the Foyer under strict rules. Expand **Upgrades by room** for missing support.
4. Follow the proposed placements in game. **Place all** updates only the planner. Room medallions can be selected separately. After using a suggested Quipolatl in game, **Mark used** records the tier and consumes one held medallion in the planner. Ctrl+Z reverses both.
5. Keep expendable rooms and skip the boss fights during maintenance. Paste a fresh screenshot after each run and check for lost support.

For a quick example, start with a four-way Path, two Bronzeworks, a Workshop, a Dynamo and an Alchemy Lab. The planner can build two tier III Smithies sharing the Workshop and Dynamo. It leaves out the Lab.

### What the scores mean

The whole-hand search compares the number of active tier III+ Smithies first, then tier IV, then setup points. It tries up to two beneficial opening cells per distinct card and chooses subsequent moves greedily. A hand with no beneficial placement uses the existing single-card fallback when safe.

The [Smithy model](src/optimizer/smithy.ts) assigns 8, 20, 80 and 115 points to tiers I–IV. An open Workshop site adds 2 and a free direct Dynamo site adds 3 below the cap. A Workshop with spare adjacent cells gets up to 2 points, an expandable Armoury gets 0.5 and a Path at the Foyer gets 15. The existing engine checks actual power through Path exits, including longer routes. A second Workshop or Generator cannot add another tier of the same kind.

These scores express priorities. They do not predict drops or guarantee a globally optimal layout. Quipolatl at tier IV and Juatalotli protection need confirmation in game. A protection suggestion simulates removing each linked Smithy, Workshop, Generator or Armoury and compares the loss of productive Smithies. It cannot predict which room will break. Verify all placements against the console before spending a medallion.

Run `npm test` and `npm run build` to validate changes. [Smithy tests](tests/smithy.test.ts) cover placement, power, active tiers, shared support, risks, medallions, history and save compatibility.

---

## Original Atziri Temple Assistant

**🌐 Онлайн: https://ex3ma1.github.io/atziri-temple-assistant/** — работает в браузере, ничего ставить не нужно.

Пошаговый помощник по строительству храма Атзири (Path of Exile 2). Вы переносите храм из игры на сетку 9×9, добавляете выпавшие Room Cards, выбираете цель (**Boss Rush** или **Farming**) — и помощник подсказывает, в какую клетку поставить выбранную карту и почему.

*A deterministic, explainable placement assistant for Path of Exile 2 Atziri's Temple. Rules are audited against game-file data (ExileDB / PoE2DB) and the PoE2 Wiki; no AI guesses where rooms go.*

> **Correctness over Intelligence.** Рекомендации считаются детерминированным алгоритмом по проверенным правилам. Спорные правила не выдаются за точные: см. [`docs/knowledge-audit.md`](docs/knowledge-audit.md).

> ✅ **Проверено для PoE2 1.0.** Данные взяты из игровых файлов 0.5.5 и 21 декабря 2026 сверены с игровыми файлами 1.0. Храм не изменился, кроме одной строки Corruption Chamber, которую мы раньше не учитывали ([DATA-8](docs/knowledge-audit.md)). Патчноуты 1.0–1.0.0c (по 18 декабря) механику храма тоже не меняли: там только исправления дверей и выпадения табличек. Для версий, которые не проверялись, приложение показывает предупреждение.

## Статус

| Этап | Содержание | Статус |
|---|---|---|
| 0 | Аудит knowledge, архитектура | ✅ готово — [`knowledge-audit.md`](docs/knowledge-audit.md), [`architecture.md`](docs/architecture.md) |
| 1 | Интерфейс: сетка 9×9 (игровой ромб / квадрат), редактор клеток, 6 карт, каталог с поиском, тиры и формы Path, Boss Rush / Farming, автосохранение | ✅ готово |
| 2 | Rules engine: связи, легальность размещения, конверсии, тиры, Generator — в двух «мирах» (подтверждённые / спорные правила) | ✅ готово |
| 3 | Оптимизатор: Boss Rush (точное дерево Штейнера до Atziri/Architect/RAC), Farming (прозрачная модель ценности), объяснения, альтернативы, Confirm placement, пошаговый пересчёт, ★ «какую карту первой» | ✅ готово |
| 4 | Именованные сохранения, отмена/повтор (100 шагов), ссылка «поделиться», экспорт/импорт JSON, защита сохранений от потери при смене данных игры; игровые иконки комнат; «кисть» для переноса храма из игры; снятие плиток с сетки | ✅ готово, всего 160 тестов |
| 5 | Распознавание скриншотов: сетка с консоли (комнаты по игровым иконкам, формы Path), сомнительные клетки подсвечиваются для проверки | ✅ v1. Читает и карты руки (до 6), и медальоны; учится на ваших исправлениях; после забега обновляет храм, показывая, что сломалось и что добавилось |
| 6 | Понятный UI: панель **Road to Atziri** (шаги Boss Rush с кнопками), план руки «что куда ставить / что пропустить и почему» | ✅ готово |
| 7 | Сверка с PoE2 1.0 (игровые файлы + патчноуты); Boss Rush: сначала дорога к Atziri, потом Architect | ✅ готово |
| 8 | Полный цикл Atziri: RAC подключается последней, после боя — новый цикл (**✓ Killed her** или Ctrl+V); Farming: в плане видно, что апгрейдит каждый шаг | ✅ готово, всего 231 тест |

## Запуск

Требуется Node.js 22+ (проверено на 24).

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit-тесты (Vitest)
npm run typecheck  # TypeScript
npm run build      # production-сборка в dist/
```

## Как пользоваться

1. **Храм уже начат в игре?** Сначала перенесите его.
   **Со скриншота:** сделайте скриншот открытой консоли храма — весь экран или только область с доской (Win+Shift+S), любое разрешение; доска должна быть видна целиком, мышь в стороне от сетки (обводку плитки под курсором приложение не примет за Path, но эту клетку подсветит для проверки) — и нажмите **Ctrl+V** в приложении — или кнопка **Screenshot** / **From screenshot**. Слева — скриншот с отметками, справа — что получилось; **оранжевые** клетки сверьте с игрой. Удобнее всего **весь экран**: одним Ctrl+V читаются сетка, карты руки (левая колонка **Room Cards**: комнаты — по иконке, Path — по форме) и медальоны (правая панель **Medallions**). Галочки **Temple grid** / **Room Cards** / **Medallions** выбирают, что заменить; кнопка **Use temple + cards + medallions** применяет всё одним шагом (Ctrl+Z отменяет). Если рамки не легли на плитки — «Grid not on the tiles? Align it». Распознавание идёт прямо в браузере, картинка никуда не отправляется.
   **После каждого забега** новый храм создавать не нужно (**New temple** сбрасывает прогресс): сделайте скриншот консоли и нажмите **Ctrl+V**. Окно называется **Update temple from screenshot** и показывает, что изменилось: **красным** — плитки, которых больше нет (сломались после забега), **зелёным** — новые, **синим** — изменённые. **Update temple** заменяет сетку, карты и медальоны, а прогресс (Architect, Royal Access), уровень и цель остаются. Если Architect's Chamber оказалась на другой клетке, окно спросит, убит ли он: после убийства камера переносится (GRID-7), галочка отметит это в прогрессе.
   **Ошибся в комнате?** Исправьте её кистью после импорта — приложение запомнит, как эта комната выглядит на вашем экране (в т. ч. серой, неактивной), и в следующий раз узнает её сама.
   **Вручную:** кнопка **Copy by hand** на пустом храме (или переключатель **Edit** в шапке).
   * в палитре **Copy from game** выберите то, что видите в игре: форму Path (повёрнута как в консоли) или комнату (иконки те же, что в игре; есть поиск по названию) — и кликайте по клеткам подряд;
   * правый клик или **⌫ Erase** — стереть, **▢ Slot** — отметить клетки, которые предлагает консоль Xipocado (*Restricted slot*);
   * клик по клетке без кисти (или сразу после покраски) — панель **Cell**: тир из игры (римская цифра на плитке), Quipolatl's Medallion, Completed;
   * **Done** — назад к советам. Тиры, связи и питание приложение считает само; в режиме Edit правила не навязываются, расхождения появятся в **Temple check**.
2. **Room Cards** — добавьте до 6 карт, которые выдала консоль. Быстрее: кнопка **From screenshot** под картами — вставьте скриншот (весь экран или вырезку только колонки карт слева; карт может быть меньше шести), приложение прочитает карты и заменит ими руку, сетку не трогая. В каталоге работает поиск и по игровому имени карты (например, «Chamber of Souls» = Alchemy Lab).
   **Medallions** (панель под картами, до 6, как справа в консоли) — **+ Add**: медальон с иконкой комнаты — это **Uromoti's Medallion**, выберите эту комнату (вкладка *With a room icon*); остальные — вкладка *Other*. Uromoti планируется как ещё одна карта: клик по нему — подсказка клетки и подсветка на сетке, **Place at …** / **Enter** ставит комнату и тратит медальон (Ctrl+Z отменяет). Допущение (правило MED-1, подписано *unverified*): комната с медальона ставится по тем же правилам, что карта этой комнаты. Остальные медальоны показаны с эффектом; Quipolatl's Medallion (+1 тир) после применения в игре отмечается на клетке в режиме Edit. Медальоны остаются при **New temple** (в игре они переходят из храма в храм). Со скриншота: кнопка **From screenshot** в панели (весь экран или вырезка панели Medallions справа) — Uromoti узнаётся по иконке комнаты, Quipolatl — по стрелке; остальные виды пока помечаются «?» — добавьте их через **+ Add**.
3. **Plan** — над каждой картой подсказка `→ E6`, **★** — карту выгоднее ставить первой, **skip** — полезной клетки для неё сейчас нет. Выберите карту (клавиши **1–6**):
   * справа — лучшая клетка крупно, вердикт и метки; кнопка **Place at …** (или **Enter**) ставит карту, затем сама выбирается следующая ★-карта;
   * **Other:** — альтернативы, клик показывает их на сетке (синее кольцо), **Esc** — назад;
   * **Why** — подробности: причины, эффекты, риски, разбор оценки, правила;
   * на сетке: **золотая** — рекомендация, **зелёные** — легальные клетки, **янтарные** — зависят от неподтверждённых правил; любую легальную можно поставить кликом;
   * **▶ Plan all N cards** (под картами) — план на всю руку разом: приложение пробует начать с каждой карты, дальше ставит по ★ и сравнивает, каким получится храм в итоге (Boss Rush — сколько плиток останется до цели, Farming — ценность храма). План показывается на сетке номерами 1…N, в панели — два списка: **Place N** (номер, клетка, карта, что даёт шаг; наведение на строку обводит клетку на сетке) и **Skip N** — карты, которым нет полезного места, с причиной (например, «нет места рядом с дорогой»). У самих карт в это время — `1 → E6` или **skip**. Пропущенные карты делать ничего не нужно: они сгорают при запуске храма (CARD-1). **Place all** (Enter) ставит всё, **Ctrl+Z** отменяет весь план целиком. Если не помогает ни одна карта, план объяснит почему (например, «дорога продолжается в E4: Path там нужен выход к E3 — ни у одной вашей Path его нет») и предложит одну наименее вредную постановку: храм запускается только с поставленной картой (CARD-7);
   * когда полезных карт не осталось, под картами появится подсказка: запускайте храм, потом Ctrl+V с новым скриншотом;
   * **снять плитку**: клик по поставленной плитке → **↩ Back to hand** (карта вернётся в руку и сразу покажет, куда её лучше поставить) или **Remove**; клавиша **Delete** делает то же. Последний ход точнее всего отменяет **Ctrl+Z** — он откатывает и конверсии, которые этот ход вызвал.
4. **Boss Rush**: точками показана запланированная дорога (точный минимум размещений до Atziri и Architect / Royal Access Chamber). Дорога строится по центральному столбцу E, комнаты уводятся в сторону как «буфер». Панель **Road to Atziri** вверху справа показывает четыре шага **Road → Architect → Royal Access → Atziri**: какой шаг сейчас, что сделать и кнопку для этого. Порядок:
   * **сначала дорога к Atziri** (в шаге Road — сколько плиток осталось), **потом Architect** (в его шаге — сколько плиток добавит ветка к нему, «beside the road» — дорога сама пройдёт рядом). Так советует гайд Maxroll для 1.0, и так же расставлены приоритеты в нашей базе знаний (STRAT-BR-6). Почему не наоборот: убийство Architect ломает около 30% храма вместо обычных 10%, а его комната после этого переезжает на другую клетку. Если убить его рано, этот удар придётся по недостроенной дороге, а ветка к нему станет тупиком. Дорогу всё равно нужно построить для каждого боя с Atziri, поэтому до первого боя выходит примерно столько же забегов, но меньше потерь. Исключение: Architect стоит прямо на дороге — тогда его убивают по пути. Убили — **✓ Killed him**;
   * дальше: **+ Add the card** (карта Royal Access Chamber из консоли Xipocado) → **▢ Mark offered tiles** (кистью **▢ Slot** отметьте клетки, которые предлагает консоль, потом **Done**) → **Show the best tile**: приложение выберет слот, который дешевле всего связать вместе с дорогой к Atziri;
   * **забег с боем**: дорога планируется сразу к RAC и к Atziri. Подключённая RAC сгорает при выходе из храма (PROG-4), поэтому приложение подключает её **последней** и только если в этом же забеге дотягивается и до Atziri. Не хватает карт — чинит дорогу, а Path, которая подключила бы RAC раньше времени, пропускает с причиной «would link the Royal Access Chamber before Atziri». Если RAC уже подключена, а Atziri нет, панель предупредит;
   * **после боя — новый цикл.** RAC сгорела, на следующий бой нужна новая, то есть снова убить Architect: его комната к этому времени уже переехала на новое место (GRID-7). Нажмите **✓ Killed her — next cycle**, или просто сделайте Ctrl+V со скриншотом после забега: если RAC пропала, окно обновления спросит «Royal Access Chamber is gone… Next cycle» (галочка стоит сразу). Панель вернётся к шагу Architect. Дорога остаётся, так что бой выходит каждый второй забег.

   Те же отметки — галочки в панели **Temple & progression**.

   **Farming**: выберите профиль (Balanced / Currency / Crafting / Experience / Lineage Gems) — оценка в очках по прозрачной таблице «что комната даёт», без цен. Каждую комнату приложение ставит туда, где она больше всего поднимает тиры: рядом с теми, кто её апгрейдит, или рядом с теми, кого апгрейдит она. Так сами собой складываются цепочки апгрейдов (STRAT-F-1): Alchemy Lab и Smithy возле Armoury, Commander возле Garrison. В плане руки у каждого шага видно, что именно он поднимает, например «Armoury E4 → III» или «Enters at II». Змейка в линию как защита от дестабилизации с 0.5.0 не работает (DESTAB-2). К тому же в линии у комнаты всего два соседа, и апгрейдеров рядом помещается меньше: например, Commander до T3 нужны три Garrison рядом (TIER-5).
5. Наведите мышь на плитку (или выберите её) — появится подпись как в игровой подсказке: имя тира (**Bronzeworks**) и «F9 · Smithy · Tier I».
   На сетке: комнаты показаны игровыми иконками, цвет ободка — семейство комнат (золотой — Restricted); золотые мосты — подтверждённые соединения, пунктир — неподтверждённые; затемнённые комнаты не связаны с Foyer (неактивны); римская цифра — тир по правилам («+» — может быть выше), ⚡ — питание от Generator.
6. Переключатель **◇ Game / □ Square**: вид «как в игре» (Foyer слева-снизу, Atziri справа-сверху) или квадратная сетка.
7. **↶ ↷** (или **Ctrl+Z / Ctrl+Y**) — отмена и повтор любых изменений храма: постановки, правки клеток, карт, загрузки и сброса. Цель, профиль и настройки при отмене не откатываются.
8. **Temples** — всё про сохранение и перенос:
   * **Save** — сохранить храм под именем (то же имя перезаписывает), клик по сохранению — загрузить;
   * **Share link** — ссылка, которая открывает этот храм на любом устройстве (храм зашит в саму ссылку, сервер не нужен);
   * **Export / Import** — храм в файл `.json` и обратно; файл проверяется так же строго, как ввод вручную, неизвестные комнаты не «угадываются»;
   * **New temple** — пустой храм, прогресс сбрасывается (отменяется через Ctrl+Z). После забега вместо этого — Ctrl+V с новым скриншотом (см. п. 1).

   Если сохранение перестало проходить проверку (например, после обновления данных под новую версию игры), оно не удаляется: остаётся в списке с причиной, его можно скачать (⤓).

### Два «мира» правил

Часть механик источники описывают противоречиво (см. [аудит](docs/knowledge-audit.md#6-неизвестные-правила-что-движок-не-утверждает)). Движок считает храм дважды: **строго** (только подтверждённое) и **мягко** (всё, что не запрещено). Рекомендации строятся по строгому варианту; разница показывается как «возможно». Список проверок в игре, которые закроют спорные правила, — в [§9 аудита](docs/knowledge-audit.md#9-что-проверить-в-игре-превращает-d-правила-в-подтверждённые).

### Обозначения

* Клетки подписаны как в шахматах: столбцы **A–I** слева направо, ряды **1–9** от Foyer к Atziri. `E1` — клетка у входа, `E9` — у камеры Атзири.
* Направления Path: **N** — к Atziri, **S** — к Foyer.
* Тиры показываются римскими цифрами (как в игре).

## Структура

```
src/
  data/          rooms.0.5.5.json (копия knowledge), errata, реестр правил, таблица взаимодействий
  domain/        типы, координаты, каталог комнат, карты, медальоны, состояние
  graph/         соединения (CONN-*) и достижимость от Foyer
  placement/     легальность размещения (PLACE-*) и применение хода с конверсиями
  upgrades/      тиры (TIER-*)
  power/         питание от Generator (POWER-*)
  engine/        deriveTemple — весь конвейер правил + предупреждения
  optimizer/     рекомендации: Boss Rush, Farming, «какую карту первой»
  persistence/   валидация/импорт JSON, автосохранение, именованные сохранения, ссылки «поделиться»
  recognition/   чтение сетки со скриншота консоли (геометрия, сравнение с иконками, коридоры Path)
  state/         reducer приложения (чистый, тестируемый)
  components/    React UI (SVG-сетка, карты, редактор, панели)
tests/           Vitest
docs/            аудит правил и архитектура
Atziri_Temple_Assistant_knowledge/   исходная база знаний (не изменяется)
```

Rules engine (этапы 2–3) — чистый TypeScript без React; см. [`docs/architecture.md`](docs/architecture.md).

## Публикация на GitHub Pages

Сайт публикуется автоматически: каждый push в ветку `main` запускает workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) — тесты → сборка (`VITE_BASE=/<repo>/`) → GitHub Pages. Если тесты падают, сайт не обновляется.

Ручная сборка под подпуть:

```bash
VITE_BASE=/atziri-temple-assistant/ npm run build
```

Храм и сохранения хранятся в LocalStorage браузера (у каждого посетителя — свои). Перенести храм на другое устройство — **Temples → Share link** или Export/Import.

## Источники

ExileDB (данные из game files 0.5.5), PoE2DB, PoE2 Wiki, гайды Maxroll / Worst Guides Ever / Exile Codex, планировщик Tetriszocker — полный список и уровни доверия в [`docs/knowledge-audit.md`](docs/knowledge-audit.md#2-источники).

Fan project, not affiliated with or endorsed by Grinding Gear Games. Иконки комнат (`public/rooms/`) — из файлов игры, © Grinding Gear Games, получены через PoE2DB; если иконка не загрузится, вместо неё показывается буквенный значок.
