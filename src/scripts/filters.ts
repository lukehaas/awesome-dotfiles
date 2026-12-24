/**
 * The filter island: reads the cards already in the page once, then shows,
 * hides and counts them as the form changes. The logic lives in
 * src/lib/filter-state.ts (unit tested); this file only touches the DOM.
 *
 * Markup contract (Filters.astro, EntryList.astro, EntryCard.astro):
 * - form[data-filters]: input[name=q], input[name=tool], input[name=os] (with data-name),
 *   [data-count] and [data-count-label] inside each option, [data-status], [data-active], [data-clear],
 *   [data-suggestions] with [data-suggestion-list] under the search box
 * - select[data-sort] with the keys of SORTS
 * - ul[data-filter-list] > li.entry[data-tools][data-os][data-stars][data-updated][data-added],
 *   text to search in [data-search], the name in h3, tools as [data-tool] links
 */
import {
  applyFilters,
  EMPTY_STATE,
  isEmpty,
  normalize,
  parseState,
  serializeState,
  suggestTools,
  type FilterItem,
  type FilterState,
  type ToolOption,
} from '../lib/filter-state.ts';
import { compareBy, isSortKey, type Sortable, type SortKey } from '../lib/sort.ts';

type Kind = 'tool' | 'os';
interface Selection {
  kind: Kind;
  value: string;
}

const split = (value: string | undefined) => (value ? value.split(' ') : []);
const setupsText = (n: number) => `${n} ${n === 1 ? 'setup' : 'setups'}`;

export function initFilters(): void {
  const form = document.querySelector<HTMLFormElement>('form[data-filters]');
  const list = document.querySelector<HTMLElement>('[data-filter-list]');
  if (!form || !list) return;

  const $ = <T extends Element>(selector: string) => form.querySelector<T>(selector);
  const search = $<HTMLInputElement>('input[name="q"]');
  const status = $<HTMLElement>('[data-status]');
  const active = $<HTMLElement>('[data-active]');
  const activeList = $<HTMLElement>('[data-active-list]');
  const clear = $<HTMLButtonElement>('[data-clear]');
  const suggestions = $<HTMLElement>('[data-suggestions]');
  const suggestionList = $<HTMLElement>('[data-suggestion-list]');
  const panel = $<HTMLDetailsElement>('[data-panel]');
  const panelCount = $<HTMLElement>('[data-panel-count]');
  const sortSelect = $<HTMLSelectElement>('[data-sort]');
  const empty = document.querySelector<HTMLElement>('[data-empty]');
  const emptyMessage = empty?.querySelector<HTMLElement>('[data-empty-message]');
  const undo = empty?.querySelector<HTMLButtonElement>('[data-undo]');
  if (!search || !status || !active || !activeList || !clear) return;

  const cards = [...list.querySelectorAll<HTMLElement>(':scope > li.entry')];
  const items: FilterItem[] = cards.map((card) => ({
    tools: new Set(split(card.dataset.tools)),
    os: new Set(split(card.dataset.os)),
    text: normalize([...card.querySelectorAll('[data-search]')].map((n) => n.textContent ?? '').join(' ')),
  }));
  const total = cards.length;
  const sortables: Sortable[] = cards.map((card) => ({
    name: card.querySelector('h3')?.textContent?.trim() ?? '',
    stars: card.dataset.stars ? Number(card.dataset.stars) : undefined,
    pushedAt: card.dataset.updated || undefined,
    addedAt: card.dataset.added || undefined,
  }));

  const inputs = (kind: Kind) => [...form.querySelectorAll<HTMLInputElement>(`input[name="${kind}"]`)];
  const allInputs = [...inputs('tool'), ...inputs('os')];
  const allowed = { tools: new Set(inputs('tool').map((i) => i.value)), os: new Set(inputs('os').map((i) => i.value)) };
  const names = new Map(allInputs.map((i) => [`${i.name}:${i.value}`, i.dataset.name ?? i.value]));
  const nameOf = ({ kind, value }: Selection) => names.get(`${kind}:${value}`) ?? value;
  const toolOptions: ToolOption[] = [...allowed.tools].map((slug) => ({ slug, name: names.get(`tool:${slug}`) ?? slug }));

  // Filters in the order they were chosen: the URL keeps it, and "undo" removes the latest.
  const initial = parseState(location.search, allowed);
  let selections: Selection[] = [
    ...initial.tools.map((value) => ({ kind: 'tool' as const, value })),
    ...initial.os.map((value) => ({ kind: 'os' as const, value })),
  ];
  search.value = initial.q;
  if (sortSelect) sortSelect.value = initial.sort;
  const currentSort = (): SortKey => (sortSelect && isSortKey(sortSelect.value) ? sortSelect.value : initial.sort);

  // Moves the cards into the chosen order: real DOM order, so tab and
  // screen-reader order follow. The HTML arrives in the default order.
  const applySort = () => {
    const compare = compareBy(currentSort());
    const order = cards.map((_, i) => i).sort((a, b) => compare(sortables[a]!, sortables[b]!));
    list.append(...order.map((i) => cards[i]!));
  };

  const currentState = (): FilterState => ({
    q: search.value,
    tools: selections.filter((s) => s.kind === 'tool').map((s) => s.value),
    os: selections.filter((s) => s.kind === 'os').map((s) => s.value),
    sort: currentSort(),
  });

  const syncCheckboxes = () => {
    const chosen = new Set(selections.map((s) => `${s.kind}:${s.value}`));
    for (const input of allInputs) input.checked = chosen.has(`${input.name}:${input.value}`);
  };

  // Where focus goes after a control removes itself (a chip, "Clear all"): the
  // search box if it's showing, else the first visible control, never a hidden one.
  // Closed <details> content can still report a size, so ask the browser
  // whether it's really shown, and check that focus actually landed.
  const focusControls = () => {
    const controls = [search, ...form.querySelectorAll<HTMLElement>('summary, input:not(:disabled), select')];
    for (const el of controls) {
      const shown = el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0;
      if (!shown) continue;
      el.focus();
      if (document.activeElement === el) return;
    }
  };

  const renderActive = (state: FilterState) => {
    // The search box is tucked away at the bottom of "All tools", so an active
    // search shows as a chip too (also for shared links, without opening the list).
    const query = state.q.trim();
    const searchChip: HTMLLIElement[] = [];
    if (query) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `“${query}” ×`;
      button.setAttribute('aria-label', `Clear search: ${query}`);
      button.addEventListener('click', () => {
        search.value = '';
        render();
        focusControls();
      });
      li.append(button);
      searchChip.push(li);
    }
    activeList.replaceChildren(
      ...searchChip,
      ...selections.map((selection) => {
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `${nameOf(selection)} ×`;
        button.setAttribute('aria-label', `Remove filter: ${nameOf(selection)}`);
        button.addEventListener('click', () => {
          remove(selection);
          focusControls();
        });
        li.append(button);
        return li;
      }),
    );
    active.hidden = isEmpty(state);
  };

  const render = () => {
    const state = currentState();
    const result = applyFilters(items, state);

    cards.forEach((card, i) => {
      card.hidden = !result.visible[i];
    });

    const selectedTools = new Set(state.tools);
    for (const input of allInputs) {
      const count =
        input.name === 'tool'
          ? selectedTools.has(input.value)
            ? result.shown
            : (result.toolCounts.get(input.value) ?? 0)
          : (result.osCounts.get(input.value) ?? 0);
      const label = input.closest('label');
      const counter = label?.querySelector('[data-count]');
      const countLabel = label?.querySelector('[data-count-label]');
      if (counter) counter.textContent = String(count);
      if (countLabel) countLabel.textContent = setupsText(count);
      // A choice that would empty the list can't be made; a made choice can always be undone.
      input.disabled = !input.checked && count === 0;
    }

    for (const li of list.querySelectorAll<HTMLElement>('[data-tool]')) {
      li.classList.toggle('selected', selectedTools.has(li.dataset.tool ?? ''));
    }

    renderSuggestions(state);
    status.textContent = isEmpty(state) ? setupsText(total) : `${result.shown} of ${setupsText(total)}`;
    if (panelCount) panelCount.textContent = selections.length ? `(${selections.length})` : '';
    renderActive(state);

    if (empty && emptyMessage && undo) {
      empty.hidden = result.shown > 0;
      if (result.shown === 0) {
        // Tool and OS choices that would empty the list are disabled, so an
        // empty list comes from the search (or a shared link): fix that first.
        const last = selections.at(-1);
        emptyMessage.textContent = state.q.trim()
          ? `No setups match “${state.q.trim()}”${selections.length ? ' with these filters' : ''}.`
          : 'No setups match these filters.';
        undo.textContent = state.q.trim() || !last ? 'Clear search' : `Remove ${nameOf(last)}`;
      }
    }

    const url = location.pathname + serializeState(state, location.search) + location.hash;
    history.replaceState(history.state, '', url);
  };

  // Tools matching the typed text. Choosing one makes it a filter and clears
  // the text, which was only a way to find the tool. The count is what
  // choosing it leads to: current filters plus this tool, without the text.
  const renderSuggestions = (state: FilterState) => {
    if (!suggestions || !suggestionList) return;
    const counts = applyFilters(items, { ...state, q: '' }).toolCounts;
    const matching = suggestTools(state.q, toolOptions, counts, state.tools);
    suggestionList.replaceChildren(
      ...matching.map((tool) => {
        const count = counts.get(tool.slug) ?? 0;
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-label', `Filter by ${tool.name}, ${setupsText(count)}`);
        const countEl = document.createElement('span');
        countEl.className = 'count';
        countEl.textContent = String(count);
        button.append(tool.name, countEl);
        button.addEventListener('click', () => {
          selections = selections.filter((s) => !(s.kind === 'tool' && s.value === tool.slug));
          selections.push({ kind: 'tool', value: tool.slug });
          search.value = '';
          syncCheckboxes();
          render();
          search.focus();
        });
        li.append(button);
        return li;
      }),
    );
    suggestions.hidden = matching.length === 0;
  };

  const remove = (selection: Selection) => {
    selections = selections.filter((s) => !(s.kind === selection.kind && s.value === selection.value));
    syncCheckboxes();
    render();
  };

  form.addEventListener('submit', (event) => event.preventDefault());

  sortSelect?.addEventListener('change', () => {
    applySort();
    render();
  });

  form.addEventListener('change', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || (input.name !== 'tool' && input.name !== 'os')) return;
    const selection: Selection = { kind: input.name, value: input.value };
    selections = selections.filter((s) => !(s.kind === selection.kind && s.value === selection.value));
    if (input.checked) selections.push(selection);
    // The same tool can appear twice (quick picks and its category): keep both in step.
    syncCheckboxes();
    render();
  });

  search.addEventListener('input', render);

  clear.addEventListener('click', () => {
    selections = [];
    search.value = EMPTY_STATE.q;
    syncCheckboxes();
    render();
    focusControls();
  });

  undo?.addEventListener('click', () => {
    const last = selections.at(-1);
    if (search.value.trim() || !last) {
      search.value = '';
      render();
    } else remove(last);
    focusControls();
  });

  // The filter panel folds away on small screens and is always open on wider ones.
  if (panel) {
    const wide = window.matchMedia('(min-width: 48rem)');
    const fit = () => {
      if (wide.matches) panel.open = true;
    };
    fit();
    wide.addEventListener('change', fit);
  }

  syncCheckboxes();
  applySort();
  render();
}
