import { WorkspaceProject, WorkspaceItem } from '../../types/workspace';

export const generateProjectHtml = (
  project: WorkspaceProject,
  items: WorkspaceItem[]
): string => {
  const formattedDate = new Date(project.updatedAt).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const itemsHtml = items
    .map((item, idx) => {
      const primaryResult =
        item.results?.items.find((r) => r.isPrimary) || item.results?.items[0];

      const inputsHtml = item.inputs
        ? Object.entries(item.inputs)
            .map(
              ([k, v]) =>
                `<span class="badge"><strong>${k}:</strong> ${String(v)}</span>`
            )
            .join(' ')
        : '<em>None</em>';

      const secondaryResultsHtml = item.results?.items
        .filter((r) => r.id !== primaryResult?.id)
        .map(
          (r) =>
            `<div class="result-sub-item"><span>${r.id}:</span> <strong>${
              r.type === 'currency'
                ? '₹' + Number(r.value).toLocaleString('en-IN')
                : String(r.value)
            }</strong></div>`
        )
        .join('') || '';

      return `
        <div class="item-card">
          <div class="item-header">
            <span class="item-number">#${idx + 1}</span>
            <h3 class="item-title">${item.title}</h3>
            <span class="category-tag">${item.calculatorId || 'Custom'}</span>
          </div>

          <div class="item-body">
            <div class="input-section">
              <div class="section-label">Inputs:</div>
              <div class="badges-wrap">${inputsHtml}</div>
            </div>

            ${
              primaryResult
                ? `
              <div class="primary-result">
                <span class="primary-label">${primaryResult.id}:</span>
                <span class="primary-value">${
                  primaryResult.type === 'currency'
                    ? '₹' + Number(primaryResult.value).toLocaleString('en-IN')
                    : String(primaryResult.value)
                }</span>
              </div>
            `
                : ''
            }

            ${
              secondaryResultsHtml
                ? `<div class="secondary-results">${secondaryResultsHtml}</div>`
                : ''
            }

            ${
              item.notes
                ? `<div class="item-notes"><strong>Note:</strong> ${item.notes}</div>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${project.title} - Smart Calculator Report</title>
        <style>
          @page {
            margin: 20mm;
            size: A4;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #1e293b;
            background-color: #ffffff;
            padding: 0;
            margin: 0;
          }
          .header {
            border-bottom: 2px solid #0056D2;
            padding-bottom: 16px;
            margin-bottom: 24px;
          }
          .brand {
            font-size: 11px;
            text-transform: uppercase;
            letter-spacing: 1px;
            color: #0056D2;
            font-weight: 700;
            margin-bottom: 4px;
          }
          .title {
            font-size: 26px;
            font-weight: 800;
            color: #0f172a;
            margin: 0 0 6px 0;
          }
          .metadata {
            font-size: 13px;
            color: #64748b;
          }
          .notes-box {
            background: #f8fafc;
            border-left: 4px solid #0056D2;
            padding: 12px 16px;
            border-radius: 4px;
            margin-bottom: 24px;
            font-size: 14px;
            line-height: 1.5;
          }
          .items-heading {
            font-size: 18px;
            font-weight: 700;
            margin: 0 0 16px 0;
            color: #1e293b;
          }
          .item-card {
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 16px;
            margin-bottom: 16px;
            page-break-inside: avoid;
          }
          .item-header {
            display: flex;
            align-items: center;
            margin-bottom: 12px;
          }
          .item-number {
            background: #0056D2;
            color: #ffffff;
            font-size: 11px;
            font-weight: 700;
            padding: 2px 8px;
            border-radius: 4px;
            margin-right: 8px;
          }
          .item-title {
            margin: 0;
            font-size: 16px;
            font-weight: 700;
            flex: 1;
          }
          .category-tag {
            font-size: 11px;
            background: #f1f5f9;
            padding: 4px 8px;
            border-radius: 4px;
            color: #475569;
          }
          .input-section {
            margin-bottom: 10px;
          }
          .section-label {
            font-size: 12px;
            color: #64748b;
            margin-bottom: 4px;
            font-weight: 600;
          }
          .badges-wrap {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
          }
          .badge {
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            padding: 4px 8px;
            border-radius: 4px;
            font-size: 12px;
          }
          .primary-result {
            background: #eff6ff;
            border: 1px solid #bfdbfe;
            padding: 10px 14px;
            border-radius: 6px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin: 12px 0 8px 0;
          }
          .primary-label {
            font-weight: 600;
            color: #1d4ed8;
            font-size: 14px;
          }
          .primary-value {
            font-weight: 800;
            color: #1d4ed8;
            font-size: 18px;
          }
          .secondary-results {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 8px;
            margin-top: 8px;
          }
          .result-sub-item {
            font-size: 12px;
            background: #f8fafc;
            padding: 6px 10px;
            border-radius: 4px;
            display: flex;
            justify-content: space-between;
          }
          .item-notes {
            margin-top: 10px;
            font-size: 13px;
            font-style: italic;
            color: #475569;
            background: #f8fafc;
            padding: 8px;
            border-radius: 4px;
          }
          .footer {
            margin-top: 32px;
            border-top: 1px solid #e2e8f0;
            padding-top: 12px;
            display: flex;
            justify-content: space-between;
            font-size: 11px;
            color: #94a3b8;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="brand">Smart Calculator Workspace Report</div>
          <h1 class="title">${project.title}</h1>
          <div class="metadata">
            <span>Category: ${(project.category || 'general').toUpperCase()}</span> |
            <span>Last Updated: ${formattedDate}</span> |
            <span>Total Calculations: ${items.length}</span>
          </div>
        </div>

        ${
          project.description
            ? `<div class="notes-box"><strong>Project Overview & Notes:</strong><br/>${project.description.replace(
                /\n/g,
                '<br/>'
              )}</div>`
            : ''
        }

        <h2 class="items-heading">Calculations Breakdown</h2>
        ${itemsHtml}

        <div class="footer">
          <span>Generated offline on device via Smart Calculator</span>
          <span>100% Deterministic Financial & Utility Suite</span>
        </div>
      </body>
    </html>
  `;
};
