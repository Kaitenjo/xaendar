import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `eslint.config.js`, shown by the page tools/eslint.
 */
export const CONFIG: SourceFile = {
  name: 'eslint.config.js',
  lang: 'ts',
  code: `import xaendar from '@xaendar/eslint-plugin';

export default [{ ignores: ['dist/'] }, xaendar.configs.recommended];`
};

/**
 * The snippet `eslint.config.js` with the rules of others, shown by the page tools/eslint.
 */
export const CONFIG_WITH_OTHERS: SourceFile = {
  name: 'eslint.config.js',
  lang: 'ts',
  code: `import js from '@eslint/js';
import xaendar from '@xaendar/eslint-plugin';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  xaendar.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: { '@xaendar/no-unsafe-html': 'warn' }
  }
);`
};

/**
 * What the rule `no-signal-mutation` reports, and what to write, shown by the page tools/eslint.
 */
export const MUTATION: SourceFile = {
  name: 'no-signal-mutation.ts',
  lang: 'ts',
  code: `private readonly _items = signal<string[]>([]);
private readonly _todos = signal<Todo[]>([]);

public add(item: string): void {
  // ✗ the signal holds the same array: nothing is updated
  this._items().push(item);
  this._items.update(items => {
    items.push(item);
    return items;
  });

  // ✓ a new array
  this._items.update(items => [...items, item]);
}

public complete(id: number): void {
  // ✗ the row of the @for shows the same object: nothing is updated
  this._todos().find(todo => todo.id === id)!.done = true;

  // ✓ a new array, with a copy of the item
  this._todos.update(todos => todos.map(todo => todo.id === id ? { ...todo, done: true } : todo));
}`
};

/**
 * What the rule `no-read-after-await` reports, and what to write, shown by the page tools/eslint.
 */
export const AFTER_AWAIT: SourceFile = {
  name: 'no-read-after-await.ts',
  lang: 'ts',
  code: `// ✗ a change of the language does not load again
this.effect(async () => {
  const user = await loadUser(this.userId());
  this._greeting.set(greet(user, this.language()));
});

// ✓ read first
this.effect(async () => {
  const language = this.language();
  const user = await loadUser(this.userId());
  this._greeting.set(greet(user, language));
});`
};

/**
 * What the rule `no-write-in-computed` reports, and what to write, shown by the page tools/eslint.
 */
export const WRITE_IN_COMPUTED: SourceFile = {
  name: 'no-write-in-computed.ts',
  lang: 'ts',
  code: `// ✗ counts how many times the value is computed, not the changes
public readonly total = computed(() => {
  this._changes.update(changes => changes + 1);
  return this.price() * this.quantity();
});

// ✓ an effect acts, a computed only gives a value
public readonly total = computed(() => this.price() * this.quantity());`
};

/**
 * What the rule `no-self-write` reports, and what to write, shown by the page tools/eslint.
 */
export const SELF_WRITE: SourceFile = {
  name: 'no-self-write.ts',
  lang: 'ts',
  code: `// ✗ whoever writes _visits makes the effect add one more
this.effect(() => {
  this.page();
  this._visits.set(this._visits() + 1);
});

// ✓ update() reads the previous value without depending on it
this.effect(() => {
  this.page();
  this._visits.update(visits => visits + 1);
});

// ✗ through a constant too: after the await it runs without end
this.effect(async () => {
  const total = this._total();
  await save(total);
  this._total.set(total + 1);
});

// ✓ the effect does not depend on the constant
this.effect(async () => {
  const total = untracked(() => this._total());
  await save(total);
  this._total.set(total + 1);
});`
};

/**
 * What the rule `require-owner` reports, and what to write, shown by the page tools/eslint.
 */
export const OWNER: SourceFile = {
  name: 'require-owner.ts',
  lang: 'ts',
  code: `public onInit(): void {
  // ✗ they go on once the component is destroyed
  effect(() => saveDraft(this.draft()));
  watch(this.page, page => logVisit(page), { owner: null });

  // ✓ they end with it
  this.effect(() => saveDraft(this.draft()));
  watch(this.page, page => logVisit(page), { owner: this });
}`
};

/**
 * What the rule `no-nested-effect` reports, and what to write, shown by the page tools/eslint.
 */
export const NESTED: SourceFile = {
  name: 'no-nested-effect.ts',
  lang: 'ts',
  code: `// ✗ each change of the chat adds an effect, and the earlier ones still run
this.effect(() => {
  const chat = this.chat();
  this.effect(() => this._show(chat, this.filter()));
});

// ✓ one effect reading both
this.effect(() => this._show(this.chat(), this.filter()));

// ✓ an inner effect, stopped before the next one is created
watch(this.chat, (chat, _previous, onCleanup) => {
  onCleanup(this.effect(() => this._show(chat, this.filter())));
}, { owner: this, immediate: true });`
};

/**
 * What the rule `no-read-at-creation` reports, and what to write, shown by the page tools/eslint.
 */
export const READ_AT_CREATION: SourceFile = {
  name: 'no-read-at-creation.ts',
  lang: 'ts',
  code: `@Property(0)
public accessor price!: InputSignal<number>;

// ✗ computed once, while the input still has its default value
public readonly double = this.price() * 2;

// ✓ follows the input
public readonly double = computed(() => this.price() * 2);

constructor() {
  super();
  // ✗ the input still has its default value here too
  this._history = [this.price()];
}

// ✓ the inputs have been given
public onInit(): void {
  this._history = [this.price()];
}`
};

/**
 * What the rule `no-uncalled-signal` reports, and what to write, shown by the page tools/eslint.
 */
export const UNCALLED: SourceFile = {
  name: 'no-uncalled-signal.ts',
  lang: 'ts',
  code: `// ✗ writes the code of a function
document.title = \`\${this.title} – Shop\`;

// ✓
document.title = \`\${this.title()} – Shop\`;

// ✗ keeps every row
const done = this.rows().filter(row => row.done);

// ✓
const done = this.rows().filter(row => row.done());`
};

/**
 * What the rule `require-untracked` reports, and what to write, shown by the page tools/eslint.
 */
export const UNTRACKED: SourceFile = {
  name: 'require-untracked.ts',
  lang: 'ts',
  code: `// ✗ the signals the code of <x-chart> reads would run the effect again
this.effect(() => {
  const chart = document.createElement('x-chart');
  chart.points = this.points();
  this._container.replaceChildren(chart);
});

// ✓ read first, then create
this.effect(() => {
  const points = this.points();
  untracked(() => {
    const chart = document.createElement('x-chart');
    chart.points = points;
    this._container.replaceChildren(chart);
  });
});`
};

/**
 * What the rule `no-unsafe-html` reports, and what to write, shown by the page tools/eslint.
 */
export const UNSAFE_HTML: SourceFile = {
  name: 'no-unsafe-html.ts',
  lang: 'ts',
  code: `// ✗ a comment can hold a script
element.innerHTML = comment.text;

// ✓ sanitized, or written by the template with @@innerHtml
element.innerHTML = sanitizeHtml(comment.text);`
};

/**
 * What the rule `no-unsafe-url` reports, and what to write, shown by the page tools/eslint.
 */
export const UNSAFE_URL: SourceFile = {
  name: 'no-unsafe-url.ts',
  lang: 'ts',
  code: `// ✗ the first may run code, the second load from any origin
const link = trustUrl(user.site);
const video = trustResourceUrl(lesson.videoUrl);

// ✓ the start of the URL is written in the code
const file = trustUrl(\`data:text/csv,\${encodeURIComponent(csv)}\`);
const map = trustResourceUrl(\`https://maps.example.com/embed?q=\${encodeURIComponent(place)}\`);`
};
