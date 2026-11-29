# Auto SDLC Pilot

Локальный пилотный репозиторий для обкатки полностью автоматического цикла разработки через **Linear + T3 Code**.

## Быстрый старт оператора

1. **Принять лицензию Xcode (один раз на Mac, чтобы заработал `git` и worktrees):**
   ```bash
   sudo xcodebuild -license accept
   ```
2. **Инициализировать Git и запушить на GitHub:**
   ```bash
   cd ~/Documents/projects/auto-sdlc-pilot
   git init -b main
   git add .
   git commit -m "chore: bootstrap autonomous SDLC pilot"
   # далее создать репо на GitHub и сделать git remote add origin ... && git push -u origin main
   ```
3. **Подключить Linear к проекту в T3 Code:**
   - В T3 Code: `Settings -> Source control & issues` -> подключить Linear API Key и привязать команду Linear к проекту **Auto SDLC Pilot**.
   - Создать в команде Linear статусы из [WORKFLOW.md](./WORKFLOW.md): `Proposed`, `Approved`, `AI Ready`, `In Progress`, `In Review`, `Done`, `Blocked`.
4. **Подключить вебхуки (если включен T3 Connect):**
   - В T3 Code `Settings -> Scheduled tasks` скопировать URL вебхуков для задач:
     - `Linear: Approved -> Spec & Breakdown`
     - `Linear: AI Ready -> Code & PR`
     - `GitHub: PR Merged -> Unblock Next`
   - Прописать их в Linear (`Settings -> API -> Webhooks`, событие `Issues`) и GitHub (`Repo -> Settings -> Webhooks`, событие `Pull requests`).
   - *Пока T3 Connect / вебхуки не подключены, можно включить локальный поллер `Linear Board Poller` (уже заведен в T3 Code в паузе) — он работает полностью локально без публичных URL!*

## Как управлять циклом (2 клика человека)
- Появилась идея в `Proposed` (от ресерч-агента или твоя) -> перетащи в **`Approved`**.
- Агенты напишут спеку, нарежут задачи, сделают код + тесты + ревью и откроют PR (`In Review`).
- Проверь PR и нажми **Merge** -> задачи актуализируются, следующие подзадачи разблокируются, а цикл улучшений предложит новые гипотезы.
