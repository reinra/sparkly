<script lang="ts">
  import { asset } from '$app/paths';
  import { browser } from '$app/environment';
  import { page } from '$app/state';
  import { Locale } from '@sparkly/common';
  import { untrack } from 'svelte';
  import { backendClient } from '../FrontendApiClient';
  import { deviceStore, initializeDeviceLocale } from '../stores/DeviceStore.svelte';
  import { provideI18n } from '$lib/i18n/i18n.svelte';
  import ThemeToggle from '../components/ThemeToggle.svelte';
  import SharePage from '../components/SharePage.svelte';
  import '../styles/global.css';

  let { children, data } = $props();
  const i18n = provideI18n(untrack(() => data.locale));
  const { t } = i18n;
  if (browser) initializeDeviceLocale(i18n.locale);
  let buildDate = $state<string | undefined>(undefined);
  let standalone = $derived(page.route.id === '/devices/[id]/preview');

  async function loadSystemInfo(locale: Locale) {
    try {
      const { status, body } = await backendClient.getSystemInfo({ query: { locale } });
      if (status === 200 && locale === i18n.locale) {
        if (body.buildDate) {
          buildDate = new Date(body.buildDate).toISOString().replace('T', ' ').split('.')[0];
        }
        deviceStore.setDeviceModes(body.deviceModes);
        deviceStore.setChangelog(body.changelog);
      }
    } catch (e) {
      console.error('Failed to fetch system info', e);
    }
  }

  $effect(() => {
    if (!standalone) void loadSystemInfo(i18n.locale);
  });

  function changeLanguage(event: Event) {
    const selection = event.currentTarget as HTMLSelectElement;
    const locale = selection.value === Locale.Estonian ? Locale.Estonian : Locale.English;
    i18n.setLocale(locale);
    void deviceStore.setLocale(locale);
  }
</script>

{#if standalone}
  {@render children()}
{:else}
  <div class="app">
    <nav>
      <div class="nav-container">
        <div class="brand-container">
          <h1 class="logo">
            <a href="/devices">
              <img src={asset('/favicon.svg')} alt="" width="28" height="28" />
              <span>Sparkly <span class="app-description">{t('layout.ledControllerForTwinklyDevices')}</span></span>
            </a>
          </h1>
          {#if buildDate}
            <div class="build-date">{t('layout.build')} {buildDate}</div>
          {/if}
        </div>
        <ul class="menu">
          <li>
            <a href="/devices" class:active={page.url.pathname === '/devices'}> {t('layout.devices')} </a>
          </li>
          <li>
            <a href="/debug" class:active={page.url.pathname === '/debug'}> {t('layout.debug')} </a>
          </li>
          <li>
            <a href="/about" class:active={page.url.pathname === '/about'}> {t('layout.about')} </a>
          </li>
          <li class="icon-item">
            <SharePage />
          </li>
          <li class="icon-item">
            <ThemeToggle />
          </li>
          <li>
            <select
              class="language-switcher"
              aria-label={t('layout.language')}
              value={i18n.locale}
              onchange={changeLanguage}
            >
              <option value={Locale.English} lang="en">English</option>
              <option value={Locale.Estonian} lang="et">Eesti</option>
            </select>
          </li>
        </ul>
      </div>
    </nav>

    <main>
      {@render children()}
    </main>
  </div>
{/if}

<style>
  .app {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }

  nav {
    background: var(--color-bg-nav);
    color: var(--color-text-nav);
    box-shadow: var(--shadow-nav);
  }

  .nav-container {
    max-width: 1200px;
    margin: 0 auto;
    padding: 0 2rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .logo {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 600;
  }

  .logo a {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: inherit;
    text-decoration: none;
  }

  .logo img {
    flex-shrink: 0;
  }

  .app-description {
    font-size: 0.85rem;
    font-weight: 400;
    opacity: 0.85;
    margin-left: 0.5rem;
  }

  .brand-container {
    display: flex;
    flex-direction: column;
  }

  .build-date {
    font-size: 0.7rem;
    opacity: 0.8;
    margin-top: 0px;
    font-weight: normal;
  }

  .menu {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    gap: 2rem;
    align-items: center;
  }

  .menu a {
    color: var(--color-text-nav);
    text-decoration: none;
    padding: 1.5rem 0;
    display: block;
    font-weight: 500;
    border-bottom: 3px solid transparent;
    transition: border-color 0.2s;
  }

  .menu a:hover {
    border-bottom-color: rgba(255, 255, 255, 0.5);
  }

  .menu a.active {
    border-bottom-color: currentColor;
  }

  .icon-item {
    display: flex;
    align-items: center;
  }

  .language-switcher {
    padding: 0.4rem;
    border: 1px solid currentColor;
    border-radius: 6px;
    color: inherit;
    background: var(--color-bg-nav);
  }

  @media (max-width: 700px) {
    .nav-container {
      flex-wrap: wrap;
      padding-inline: 1rem;
    }
    .menu {
      flex-wrap: wrap;
      gap: 0 1rem;
      padding: 0;
    }
    .menu a {
      padding-block: 0.75rem;
    }
  }

  main {
    flex: 1;
    max-width: 2000px;
    margin: 0 auto;
    padding: 2rem;
    width: 100%;
    box-sizing: border-box;
  }
</style>
