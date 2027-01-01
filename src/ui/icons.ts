const icon = (paths: string) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
export const icons = {
  scissors: icon('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 19M8.1 15.900 20 5"/>'),
  letter: icon('<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3"/>'),
  back: icon('<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  close: icon('<path d="M6 6l12 12M18 6 6 18"/>'),
  chat: icon('<path d="M4 5h16v11H10l-5 4v-4H4z"/>'),
  bill: icon('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>'),
  mail: icon('<path d="M3 6h18v12H3zM3 7l9 7 9-7"/>'),
  photo: icon('<path d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5"/><circle cx="15.500" cy="9" r="1.300"/>'),
  lock: icon('<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>'),
  check: icon('<path d="M5 13l4.500 4.500L19 7"/>'),
  copy: icon('<path d="M9 9h11v11H9zM5 15H4V4h11v1"/>'),
  print: icon('<path d="M7 9V3h10v6M7 17H4v-8h16v8h-3M7 14h10v7H7z"/>'),
  down: icon('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'),
  file: icon('<path d="M6 3h8l4 4v14H6z"/>'),
};
