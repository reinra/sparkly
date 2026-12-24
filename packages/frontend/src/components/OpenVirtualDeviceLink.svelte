<script lang="ts">
  let { deviceId }: { deviceId: string } = $props();
</script>

<a href="/virtual-devices/{deviceId}" target="_blank" rel="noopener" title="Open virtual device in a new tab">
  Open virtual device
</a>

<style>
  a {
    display: inline-block;
    background: var(--color-secondary);
    color: white;
    border-radius: 6px;
    padding: 0.35rem 0.9rem;
    font-size: 0.85rem;
    font-weight: 600;
    text-decoration: none;
    transition: background 0.2s;
  }

  a:hover {
    background: var(--color-secondary-hover);
  }

  a:focus-visible {
    outline: 2px solid var(--color-secondary);
    outline-offset: 2px;
  }
</style>
