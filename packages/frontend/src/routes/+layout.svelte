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

  function changeLanguage() {
    const locale = i18n.locale === Locale.Estonian ? Locale.English : Locale.Estonian;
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
          <li class="toolbar-actions">
            <SharePage />
            <ThemeToggle />
            <button
              type="button"
              class="language-switcher"
              title={t('layout.switchLanguage')}
              aria-label={t('layout.switchLanguage')}
              onclick={changeLanguage}
            >
              {#if i18n.locale === Locale.Estonian}
                <svg width="18" height="18" viewBox="0 0 30 18" aria-hidden="true">
                  <path fill="#0072ce" d="M0 0h30v6H0z" />
                  <path fill="#000" d="M0 6h30v6H0z" />
                  <path fill="#fff" d="M0 12h30v6H0z" />
                </svg>
              {:else}
                <svg width="18" height="18" viewBox="0 0 60 30" aria-hidden="true">
                  <path fill="#012169" d="M0 0h60v30H0z" />
                  <path fill="#fff" d="M0 0h6l54 27v3h-6L0 3zm60 0v3L6 30H0v-3L54 0z" />
                  <path fill="#c8102e" d="M0 0v2l26 13h4zm60 0h-4L30 13v2zM0 30h4l26-13v-2zm60 0v-2L34 15h-4z" />
                  <path fill="#fff" d="M25 0h10v30H25zM0 10h60v10H0z" />
                  <path fill="#c8102e" d="M27 0h6v30h-6zM0 12h60v6H0z" />
                </svg>
              {/if}
            </button>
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

  .toolbar-actions {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }

  .language-switcher {
    display: flex;
    padding: 0.4rem;
    border: 1px solid rgba(255, 255, 255, 0.3);
    border-radius: 6px;
    color: inherit;
    background: transparent;
    cursor: pointer;
  }

  .language-switcher:hover {
    background: rgba(255, 255, 255, 0.15);
  }

  @media (max-width: 700px) {
    .nav-container {
      flex-wrap: wrap;
      padding-inline: 0.75rem;
    }
    .menu {
      flex-wrap: wrap;
      gap: 0 clamp(0.625rem, 3vw, 1rem);
    }
    .menu a {
      padding-block: 0.75rem;
    }
  }

  @media (max-width: 360px) {
    .menu {
      column-gap: 0.5625rem;
    }

    .menu a {
      font-size: 0.9rem;
    }

    .toolbar-actions {
      gap: 0.25rem;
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

  @media (max-width: 700px) {
    main {
      padding: 1rem 0.75rem;
    }
  }
</style>
