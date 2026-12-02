/**
 * User settings of every recording: the default dark theme, no first-run pages, no AI or update
 * prompts, custom menus and title bar (so that they are part of the page and get recorded), and an
 * editor without the decorations that would flicker in a GIF. A scenario's settings go on top.
 */
export const BASE_SETTINGS: Readonly<Record<string, unknown>> = {
    'workbench.colorTheme': 'Default Dark Modern',
    'workbench.startupEditor': 'none',
    'workbench.tips.enabled': false,
    'workbench.enableExperiments': false,
    'workbench.welcomePage.walkthroughs.openOnInstall': false,
    'workbench.secondarySideBar.defaultVisibility': 'hidden',
    'workbench.editor.empty.hint': 'hidden',
    'workbench.layoutControl.enabled': false,
    'workbench.hover.delay': 500,
    'chat.disableAIFeatures': true,
    'chat.commandCenter.enabled': false,
    'window.restoreWindows': 'none',
    'window.newWindowDimensions': 'maximized',
    'window.titleBarStyle': 'custom',
    'window.menuStyle': 'custom',
    'window.confirmBeforeClose': 'never',
    'editor.minimap.enabled': false,
    'editor.fontSize': 14,
    'editor.cursorBlinking': 'solid',
    'editor.accessibilitySupport': 'off',
    'editor.stickyScroll.enabled': false,
    'editor.hover.enabled': 'off',
    'editor.lightbulb.enabled': 'off',
    'editor.occurrencesHighlight': 'off',
    'editor.selectionHighlight': false,
    'explorer.autoReveal': false,
    'explorer.confirmDragAndDrop': false,
    'files.hotExit': 'off',
    'git.openRepositoryInParentFolders': 'never',
    // On, so that Git does not ask whether to turn it on after the first fetch
    'git.autofetch': true,
    'git.autofetchPeriod': 3600,
    'git.confirmSync': false,
    'extensions.autoUpdate': false,
    'extensions.autoCheckUpdates': false,
    'extensions.ignoreRecommendations': true,
    'update.mode': 'none',
    'update.titleBar': false,
    'update.showReleaseNotes': false,
    'telemetry.telemetryLevel': 'off',
    'security.workspace.trust.enabled': false,
    'terminal.integrated.enablePersistentSessions': false
};
