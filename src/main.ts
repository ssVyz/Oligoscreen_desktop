// Oligoscreen Desktop - Main entry point
import './style.css';
import { state, subscribe, updateState } from './state.ts';
import { getSystemThreadCount } from './api.ts';
import { renderInputTab } from './components/tabs/input-tab.ts';
import { renderAnalysisTab } from './components/tabs/analysis-tab.ts';
import { renderWorklistTab } from './components/tabs/worklist-tab.ts';
import { renderResultsTab, invalidateResultsShell } from './components/tabs/results-tab.ts';
import { renderStatusBar } from './components/status-bar.ts';
import type { Tab } from './types.ts';

const TABS: { id: Tab; label: string }[] = [
  { id: 'input', label: 'Input Data' },
  { id: 'analysis', label: 'Analysis Setup' },
  { id: 'worklist', label: 'Worklist' },
  { id: 'results', label: 'Results' },
];

let renderScheduled = false;
let previousTab: Tab | null = null;

function scheduleRender(): void {
  if (renderScheduled) return;
  renderScheduled = true;
  requestAnimationFrame(() => {
    renderScheduled = false;
    renderApp();
  });
}

function renderApp(): void {
  const tabNav = document.getElementById('tab-nav')!;
  const tabContent = document.getElementById('tab-content')!;
  const statusContainer = document.getElementById('status-container')!;

  // If we switched away from the results tab, invalidate its shell
  // so it does a full rebuild when we return.
  if (previousTab === 'results' && state.currentTab !== 'results') {
    invalidateResultsShell();
  }
  previousTab = state.currentTab;

  // Render tab navigation
  tabNav.innerHTML = TABS.map(
    (tab) =>
      `<button class="tab-btn ${state.currentTab === tab.id ? 'active' : ''}" data-tab="${tab.id}">
        ${tab.label}
        ${tab.id === 'worklist' && state.worklist.length > 0 ? `<span class="tab-badge">${state.worklist.length}</span>` : ''}
      </button>`,
  ).join('');

  // Bind tab click events
  tabNav.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = (btn as HTMLElement).dataset.tab as Tab;
      updateState({ currentTab: tab });
    });
  });

  // Render active tab
  switch (state.currentTab) {
    case 'input':
      renderInputTab(tabContent);
      break;
    case 'analysis':
      renderAnalysisTab(tabContent);
      break;
    case 'worklist':
      renderWorklistTab(tabContent);
      break;
    case 'results':
      renderResultsTab(tabContent);
      break;
  }

  // Render status bar
  renderStatusBar(statusContainer);
}

// Initialize
async function init(): Promise<void> {
  try {
    const threadCount = await getSystemThreadCount();
    updateState({ systemThreadCount: threadCount, manualThreadCount: threadCount });
  } catch {
    // Use defaults
  }

  subscribe(scheduleRender);
  renderApp();
}

init();
