/** Shell-level UI state shared by the navigation and the sheets it opens. */
class UiState {
  quickAddOpen = $state(false);
  workspaceSheetOpen = $state(false);
}

export const ui = new UiState();

/** Classes that turn the shared Modal into a bottom sheet on phones. */
export const SHEET_CLASS =
  'top-auto bottom-0 translate-y-0 rounded-b-none pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2 sm:rounded-b-2xl';
