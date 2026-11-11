import test from 'node:test';
import assert from 'node:assert';
import { generateProjectHtml } from '../src/services/workspace/htmlReportGenerator';
import { WorkspaceProject, WorkspaceItem } from '../src/types/workspace';

test('generateProjectHtml produces complete, valid HTML with calculation details', () => {
  const project: WorkspaceProject = {
    id: 'proj_abc',
    title: 'Dream House Budget',
    description: 'SBI vs HDFC 20-Year Home Loan Quotes',
    category: 'finance',
    isPinned: true,
    isArchived: false,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  };

  const items: WorkspaceItem[] = [
    {
      id: 'item_1',
      projectId: 'proj_abc',
      itemType: 'calculation',
      calculatorId: 'finance-emi',
      title: 'HDFC Home Loan Quote',
      inputs: { principal: 5000000, rate: 8.5, tenure: 20 },
      results: {
        items: [
          { id: 'emi', labelKey: 'calculators.emi.monthlyEmi', value: 43391, type: 'currency', isPrimary: true },
          { id: 'totalInterest', labelKey: 'calculators.emi.totalInterest', value: 5413840, type: 'currency' },
        ],
      },
      notes: 'Includes zero processing fee waiver',
      orderIndex: 0,
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
  ];

  const html = generateProjectHtml(project, items);

  assert.ok(html.includes('Dream House Budget'), 'HTML must contain project title');
  assert.ok(html.includes('SBI vs HDFC 20-Year Home Loan Quotes'), 'HTML must contain project description');
  assert.ok(html.includes('HDFC Home Loan Quote'), 'HTML must contain item title');
  assert.ok(html.includes('5000000'), 'HTML must contain input amounts');
  assert.ok(html.includes('43,391'), 'HTML must contain formatted currency output');
  assert.ok(html.includes('zero processing fee waiver'), 'HTML must contain user notes');
  assert.ok(html.includes('Generated offline on device via Smart Calculator'), 'HTML must have offline footer');
});

test('generateProjectHtml handles empty items list safely', () => {
  const project: WorkspaceProject = {
    id: 'proj_empty',
    title: 'Empty Workspace',
    description: '',
    category: 'general',
    isPinned: false,
    isArchived: false,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  };

  const html = generateProjectHtml(project, []);
  assert.ok(html.includes('Empty Workspace'));
  assert.ok(html.includes('<!DOCTYPE html>'));
});
