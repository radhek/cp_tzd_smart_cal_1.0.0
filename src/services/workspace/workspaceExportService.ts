import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';
import { WorkspaceProject, WorkspaceItem } from '../../types/workspace';
import { generateProjectHtml } from './htmlReportGenerator';

export class WorkspaceExportService {
  /**
   * Generates a printable HTML string for the project
   */
  static generateProjectHtml(
    project: WorkspaceProject,
    items: WorkspaceItem[]
  ): string {
    return generateProjectHtml(project, items);
  }

  /**
   * Generates a PDF file locally and triggers native share
   */
  static async exportPdfAndShare(
    project: WorkspaceProject,
    items: WorkspaceItem[]
  ): Promise<void> {
    const html = this.generateProjectHtml(project, items);

    // Render PDF completely on device using native PrintManager
    const { uri } = await Print.printToFileAsync({
      html,
      base64: false,
    });

    const isAvailable = await Sharing.isAvailableAsync();
    if (isAvailable) {
      await Sharing.shareAsync(uri, {
        UTI: 'com.adobe.pdf',
        mimeType: 'application/pdf',
        dialogTitle: `Share ${project.title} PDF`,
      });
    } else {
      await Share.share({
        message: `PDF generated at ${uri}`,
        title: project.title,
      });
    }
  }

  /**
   * Shares a text summary of the project
   */
  static async shareTextSummary(
    project: WorkspaceProject,
    items: WorkspaceItem[]
  ): Promise<void> {
    let summaryText = `PROJECT: ${project.title.toUpperCase()}\n`;
    if (project.description) {
      summaryText += `Notes: ${project.description}\n`;
    }
    summaryText += `----------------------------------------\n\n`;

    items.forEach((item, idx) => {
      summaryText += `${idx + 1}. ${item.title}\n`;
      if (item.inputs) {
        summaryText += `   Inputs: ${Object.entries(item.inputs)
          .map(([k, v]) => `${k}=${v}`)
          .join(', ')}\n`;
      }
      if (item.results) {
        const primary =
          item.results.items.find((i) => i.isPrimary) || item.results.items[0];
        if (primary) {
          summaryText += `   Output: ${primary.id} = ${primary.value}\n`;
        }
      }
      if (item.notes) {
        summaryText += `   Note: ${item.notes}\n`;
      }
      summaryText += `\n`;
    });

    summaryText += `Shared via Smart Calculator Workspace (100% Offline)`;

    await Share.share({
      message: summaryText,
      title: project.title,
    });
  }

  /**
   * Exports project and items as JSON backup text
   */
  static async exportJsonBackup(
    project: WorkspaceProject,
    items: WorkspaceItem[]
  ): Promise<void> {
    const backupData = {
      project,
      items,
      exportedAt: Date.now(),
      appVersion: '1.0.0',
    };

    const jsonString = JSON.stringify(backupData, null, 2);

    await Share.share({
      message: jsonString,
      title: `${project.title}-backup.json`,
    });
  }
}
