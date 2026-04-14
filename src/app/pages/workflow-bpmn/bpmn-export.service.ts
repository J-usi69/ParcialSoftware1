import { Injectable } from '@angular/core';
import { jsPDF } from 'jspdf';

export interface ReporteMetadata {
  version: number;
  total: number;
  kpis: { label: string; count: number }[];
}

@Injectable({
  providedIn: 'root'
})
export class BpmnExportService {

  async generarPdf(svgString: string, metadata: ReporteMetadata) {
    if (!svgString) return;

    try {
      // 1. Snapshot the BPMN Diagram directly from SVG
      const widthMatch = svgString.match(/width="([^"]+)"/);
      const heightMatch = svgString.match(/height="([^"]+)"/);
      const svgWidth = widthMatch ? parseFloat(widthMatch[1]) : 1000;
      const svgHeight = heightMatch ? parseFloat(heightMatch[1]) : 800;

      // Force white background
      const safeSvg = svgString.replace('<svg ', '<svg style="background: white;" ');
      const svgBlob = new Blob([safeSvg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = svgWidth * 1.5;
        canvas.height = svgHeight * 1.5;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }

        const imgData = canvas.toDataURL('image/png', 1.0);
        URL.revokeObjectURL(url);
        this.renderPdfOutput(imgData, canvas.width, canvas.height, metadata);
      };
      
      img.src = url;
    } catch (e) {
      console.error('Error procesando imagen para PDF BPMN:', e);
    }
  }

  private renderPdfOutput(imgData: string, pxWidth: number, pxHeight: number, metadata: ReporteMetadata) {
    try {
      // 2. Initialize PDF in Landscape mode (A4 format = 297mm x 210mm)
      const pdf = new jsPDF('l', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      // 3. Header Styling (Neo-brutalist)
      pdf.setFillColor(15, 23, 42); // slate-900 background for top bar
      pdf.rect(0, 0, pageWidth, 25, 'F');
      
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('courier', 'bold');
      pdf.setFontSize(16);
      pdf.text('REPORTE OFICIAL: ESTADO DE WORKFLOW (BPMN)', 15, 16);

      // Metadata section
      pdf.setTextColor(15, 23, 42);
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'bold');
      
      pdf.text('FECHA DEL CORTE:', 15, 35);
      pdf.setFont('helvetica', 'normal');
      pdf.text(new Date().toLocaleString('es-ES'), 50, 35);
      
      pdf.setFont('helvetica', 'bold');
      pdf.text('VERSION DEL DIAGRAMA:', 220, 35);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`v${metadata.version}`, 265, 35);

      // KPIs Section
      pdf.setDrawColor(15, 23, 42);
      pdf.setLineWidth(0.5);
      pdf.line(15, 42, pageWidth - 15, 42); // Top divider
      
      pdf.setFont('courier', 'bold');
      pdf.setFontSize(11);
      pdf.text('RESUMEN DE COLAS:', 15, 50);

      pdf.setFontSize(9);
      let xOffset = 65;
      const yOffset = 50;
      for (const kpi of metadata.kpis) {
        pdf.setFont('helvetica', 'bold');
        pdf.text(`${kpi.label}:`, xOffset, yOffset);
        
        pdf.setFont('helvetica', 'normal');
        pdf.text(`${kpi.count}`, xOffset + 25, yOffset);
        xOffset += 45;
      }
      
      pdf.line(15, 56, pageWidth - 15, 56); // Bottom divider

      // 4. BPMN Image Attachment
      const margin = 15;
      const pdfImgWidth = pageWidth - (margin * 2);
      let pdfImgHeight = (pxHeight * pdfImgWidth) / pxWidth;
      
      const startY = 64;
      const maxImgHeight = pageHeight - startY - margin; 
      
      // If height is too big for page, shrink width proportionally
      if (pdfImgHeight > maxImgHeight) {
        pdfImgHeight = maxImgHeight;
        // pdfImgWidth = (imgProps.width * pdfImgHeight) / imgProps.height; // Can adjust width and center it if we wanted to
      }

      // Draw Brutalist Shadow
      const shadowOffset = 2;
      pdf.setFillColor(15, 23, 42); // slate-900 shadow
      pdf.rect(margin + shadowOffset, startY + shadowOffset, pdfImgWidth, pdfImgHeight, 'F');
      
      // Draw actual image with outline
      pdf.setFillColor(255, 255, 255);
      pdf.rect(margin, startY, pdfImgWidth, pdfImgHeight, 'F'); // White background inside image frame
      pdf.addImage(imgData, 'PNG', margin, startY, pdfImgWidth, pdfImgHeight);
      
      pdf.setDrawColor(15, 23, 42);
      pdf.setLineWidth(1);
      pdf.rect(margin, startY, pdfImgWidth, pdfImgHeight, 'S'); // Solid block outline

      // 5. Footer Details
      pdf.setFont('courier', 'normal');
      pdf.setFontSize(8);
      pdf.text(
        `Generado automáticamente por WorkflowApp Engine. Total de tickets vivos: ${metadata.total}.`, 
        15, pageHeight - 8
      );
      
      // 6. Provide download
      pdf.save(`workflow-reporte-${new Date().getTime()}.pdf`);
      
    } catch (e) {
      console.error('Error al generar PDF del BPMN:', e);
    }
  }
}
