<script lang="ts">
  import { useI18n } from '$lib/i18n/i18n.svelte';

  const { t } = useI18n();

  interface Props {
    /** Names of the effects that will be deleted. */
    names: string[];
    all: boolean;
    onconfirm: () => void;
    oncancel: () => void;
  }

  let { names, all, onconfirm, oncancel }: Props = $props();

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') oncancel();
  }

  /** Lets Enter confirm, so that the whole action can be done from the keyboard. */
  function focusOnOpen(button: HTMLButtonElement) {
    button.focus();
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="overlay" onclick={oncancel}>
  <div
    class="dialog"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="delete-saved-title"
    tabindex="-1"
    onclick={(e) => e.stopPropagation()}
  >
    <h3 id="delete-saved-title">{t(all ? 'savedEffects.deleteAll' : 'savedEffects.delete')}</h3>
    <ul>
      {#each names as name}
        <li>{name}</li>
      {/each}
    </ul>
    <p>{t('savedEffects.restoreHint')}</p>
    <div class="button-row">
      <button class="cancel-button" onclick={oncancel}>{t('savedEffects.cancel')}</button>
      <button class="confirm-button" onclick={onconfirm} use:focusOnOpen>{t('savedEffects.delete')}</button>
    </div>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    background: var(--color-overlay);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
  }

  .dialog {
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    border-radius: 12px;
    padding: 2rem;
    width: min(460px, calc(100vw - 2rem));
    box-shadow: var(--shadow-dialog);
  }

  h3 {
    margin: 0 0 0.75rem;
    color: var(--color-danger);
    font-size: 1.3rem;
  }

  ul {
    max-height: 40vh;
    overflow-y: auto;
  }

  .button-row {
    display: flex;
    gap: 0.75rem;
    margin-top: 1.5rem;
  }

  button {
    flex: 1;
    border: none;
    border-radius: 6px;
    padding: 0.6rem 1.5rem;
    font-size: 1rem;
    font-weight: 500;
    cursor: pointer;
  }

  .cancel-button {
    background: var(--color-btn-neutral);
    color: var(--color-btn-neutral-text);
  }

  .confirm-button {
    background: var(--color-danger);
    color: white;
  }
</style>
