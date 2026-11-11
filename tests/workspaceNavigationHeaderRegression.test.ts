import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';

describe('Workspace Navigation Header UI & Localization Regression Audit', () => {
  const en = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/i18n/locales/en/translation.json'), 'utf8'));
  const hi = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/i18n/locales/hi/translation.json'), 'utf8'));
  const gu = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/i18n/locales/gu/translation.json'), 'utf8'));

  test('Title translation keys exist and provide professional user-friendly titles in EN, HI, GU', () => {
    // Top navigation bar title must be "Smart Workspace"
    assert.equal(en.workspace.title, 'Smart Workspace');
    assert.equal(hi.workspace.title, 'स्मार्ट वर्कस्पेस');
    assert.equal(gu.workspace.title, 'સ્માર્ટ વર્કસ્પેસ');

    // General project title
    assert.equal(en.workspace.generalProjectTitle, 'General / Everyday Finance');
    assert.equal(hi.workspace.generalProjectTitle, 'सामान्य / दैनिक वित्त');
    assert.equal(gu.workspace.generalProjectTitle, 'સામાન્ય / દૈનિક નાણાં');

    // Calculator fallback title
    assert.equal(en.common.calculator, 'Calculator');
    assert.equal(hi.common.calculator, 'कैलकुलेटर');
    assert.equal(gu.common.calculator, 'કેલ્ક્યુલેટર');

    // AI calculator title
    assert.equal(en.aiCalculator.title, 'AI Smart Calculator');
    assert.equal(hi.aiCalculator.title, 'एआई स्मार्ट कैलकुलेटर');
    assert.equal(gu.aiCalculator.title, 'AI સ્માર્ટ કેલ્ક્યુલેટર');
  });

  test('Plural and singular count labels are defined for dynamic project metadata subtitles', () => {
    // English
    assert.equal(en.workspace.calculationCount_one, '{{count}} calculation');
    assert.equal(en.workspace.calculationCount_other, '{{count}} calculations');
    assert.equal(en.workspace.contactCount_one, '{{count}} contact');
    assert.equal(en.workspace.contactCount_other, '{{count}} contacts');
    assert.equal(en.workspace.transactionCount_one, '{{count}} transaction');
    assert.equal(en.workspace.transactionCount_other, '{{count}} transactions');
    assert.equal(en.workspace.purchaseCount_one, '{{count}} purchase');
    assert.equal(en.workspace.purchaseCount_other, '{{count}} purchases');

    // Hindi
    assert.equal(hi.workspace.calculationCount_one, '{{count}} गणना');
    assert.equal(hi.workspace.calculationCount_other, '{{count}} गणनाएं');
    assert.equal(hi.workspace.contactCount_one, '{{count}} संपर्क');
    assert.equal(hi.workspace.contactCount_other, '{{count}} संपर्क');

    // Gujarati
    assert.equal(gu.workspace.calculationCount_one, '{{count}} ગણતરી');
    assert.equal(gu.workspace.calculationCount_other, '{{count}} ગણતરીઓ');
    assert.equal(gu.workspace.contactCount_one, '{{count}} સંપર્ક');
    assert.equal(gu.workspace.contactCount_other, '{{count}} સંપર્કો');
  });

  test('Verify RootLayout explicitly declares Stack.Screen with non-internal route titles', () => {
    const layoutSource = fs.readFileSync(path.join(process.cwd(), 'src/app/_layout.tsx'), 'utf8');

    // Ensure raw technical routes are never unmapped
    assert.ok(layoutSource.includes('name="workspace/[id]"'), 'workspace/[id] must be declared in root layout');
    assert.ok(layoutSource.includes('name="workspace/index"'), 'workspace/index must be declared in root layout');
    assert.ok(layoutSource.includes('name="ai-calculator"'), 'ai-calculator must be declared in root layout');
    assert.ok(layoutSource.includes('name="calculator/[id]"'), 'calculator/[id] must be declared in root layout');

    // Titles must use localized titles
    assert.ok(layoutSource.includes("title: t('workspace.title', 'Smart Workspace')"));
  });

  test('Verify workspace/[id].tsx renders Stack.Screen with Smart Workspace title and Left Back button', () => {
    const screenSource = fs.readFileSync(path.join(process.cwd(), 'src/app/workspace/[id].tsx'), 'utf8');

    // Stack.Screen configured
    assert.ok(screenSource.includes("<Stack.Screen"), 'Must render Stack.Screen in [id].tsx');
    assert.ok(screenSource.includes("title: t('workspace.title', 'Smart Workspace')"), 'Title must be localized Smart Workspace');
    assert.ok(screenSource.includes('headerLeft: () =>'), 'Must configure headerLeft back button');
    assert.ok(screenSource.includes('router.back()'), 'headerLeft must call router.back()');

    // Project Information Section below top bar
    assert.ok(screenSource.includes('styles.projectInfoSection'), 'Must have project information section');
    assert.ok(screenSource.includes('{displayProject.title}'), 'Must display dynamic project name');
    assert.ok(screenSource.includes('{subtitleText}'), 'Must display dynamic subtitle counts');
    assert.ok(screenSource.includes('Share2'), 'Must preserve share action');

    // Extra padding regression check (do not introduce unnecessary extra header height)
    assert.ok(!screenSource.includes('styles.projectInfoSection, { paddingTop: insets.top + 8 }'), 'Must not duplicate insets.top on projectInfoSection');
  });

  test('Verify workspace/index.tsx suppresses internal expo router path header', () => {
    const indexSource = fs.readFileSync(path.join(process.cwd(), 'src/app/workspace/index.tsx'), 'utf8');
    assert.ok(indexSource.includes("<Stack.Screen"), 'Must render Stack.Screen in index.tsx');
    assert.ok(indexSource.includes("headerShown: false"), 'Must hide raw navigation header so internal path is never shown');
  });
});
