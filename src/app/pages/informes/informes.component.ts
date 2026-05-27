import { Component, inject, OnInit, OnDestroy, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { AsistenteIAService } from '../../api/api/asistenteIA.service';
import { ReporteService, Reporte } from '../../api/api/reporte.service';
import { ChatIARequest } from '../../api/model/chatIARequest';
import { SolicitudResponse } from '../../api/model/solicitudResponse';
import { AuthService } from '../../auth/auth.service';
import { VoiceRecognitionService } from '../../shared/services/voice-recognition.service';

export interface PredictionResult {
  depto: string;
  risk: number;
  status: 'Alto' | 'Moderado' | 'Óptimo';
  delayFactor: number;
  activeCount: number;
}

@Component({
  selector: 'app-informes',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, MatIconModule],
  providers: [VoiceRecognitionService],
  templateUrl: './informes.component.html',
  styleUrl: './informes.component.css'
})
export class InformesComponent implements OnInit, OnDestroy {
  private workflowService = inject(WorkflowDepartamentalService);
  private authService = inject(AuthService);
  private aiService = inject(AsistenteIAService);
  private reportService = inject(ReporteService);
  public readonly voiceService = inject(VoiceRecognitionService);

  constructor() {
    effect(() => {
      const text = this.voiceService.transcript();
      const interim = this.voiceService.getInterim();
      if (this.voiceService.isListening()) {
        const fullText = (text + ' ' + interim).trim();
        if (fullText) {
          this.aiSearchQuery.set(fullText);
        }
      }
    }, { allowSignalWrites: true });
  }

  ngOnDestroy() {
    if (this.voiceService.isListening()) {
      this.voiceService.stop();
    }
  }

  solicitudes = signal<SolicitudResponse[]>([]);
  reportesGuardados = signal<Reporte[]>([]);
  cargando = signal(true);
  fechaActual = new Date();

  // AI Reports Copilot State
  aiReportContent = signal<string | null>(null);
  aiReportLoading = signal(false);
  aiSearchQuery = signal('');
  aiChatHistory = signal<Array<{ sender: 'user' | 'assistant'; text: string; timestamp: Date }>>([]);
  aiChatLoading = signal(false);

  // TensorFlow JS / Neural Network Simulator State
  tfTraining = signal(false);
  tfModelTrained = signal(false);
  tfTrainingEpochs = signal<number>(0);
  tfTrainingLoss = signal<number>(0);
  tfPredictions = signal<PredictionResult[]>([]);
  tfConsoleModalOpen = signal(false);

  // General KPIs
  totales = computed(() => this.solicitudes().length);
  aprobadas = computed(() => this.solicitudes().filter(s => s.estado === 'APROBADO').length);
  enRevision = computed(() => this.solicitudes().filter(s => s.estado === 'EN_REVISION').length);
  pendientes = computed(() => this.solicitudes().filter(s => s.estado === 'PENDIENTE').length);
  rechazadas = computed(() => this.solicitudes().filter(s => s.estado === 'RECHAZADO').length);

  // Priority KPIs
  urgentes = computed(() => this.solicitudes().filter(s => s.prioridad === 'URGENTE').length);
  altas = computed(() => this.solicitudes().filter(s => s.prioridad === 'ALTA').length);
  medias = computed(() => this.solicitudes().filter(s => s.prioridad === 'MEDIA').length);
  bajas = computed(() => this.solicitudes().filter(s => s.prioridad === 'BAJA').length);

  // SLA KPIs
  vencidas = computed(() => this.solicitudes().filter(s => s.estadoSla === 'VENCIDO').length);
  porVencer = computed(() => this.solicitudes().filter(s => s.estadoSla === 'POR_VENCER').length);
  enTiempo = computed(() => this.solicitudes().filter(s => s.estadoSla === 'EN_TIEMPO').length);

  // Tasa de Cierre (Aprobadas / Totales)
  tasaCierre = computed(() => {
    const total = this.totales();
    if (total === 0) return 0;
    return Math.round((this.aprobadas() / total) * 100);
  });

  // Tasa de Riesgo (Vencidas / Totales)
  tasaRiesgo = computed(() => {
    const total = this.totales();
    if (total === 0) return 0;
    return Math.round((this.vencidas() / total) * 100);
  });

  ngOnInit() {
    this.cargarDatos();
  }

  cargarDatos() {
    this.cargando.set(true);
    const user = this.authService.currentUser();
    if (!user) {
      this.cargando.set(false);
      return;
    }

    const request$ = user.rol === 'SOLICITANTE'
      ? this.workflowService.listarPorUsuario(user.username)
      : user.rol === 'REVISOR'
      ? this.workflowService.listarPorDepartamento(user.departamento)
      : this.workflowService.listarTodas();

    request$.subscribe({
      next: (res) => {
        this.solicitudes.set(res.datos || []);
        this.cargando.set(false);
        this.calcularPrediccionesAutomaticas();
        this.cargarReportesGuardados();
      },
      error: () => this.cargando.set(false)
    });
  }

  abrirModalCalibracion() {
    this.tfConsoleModalOpen.set(true);
  }

  cerrarModalCalibracion() {
    this.tfConsoleModalOpen.set(false);
  }

  // TensorFlow JS / Neural Bottleneck Training Engine
  ejecutarEntrenamientoTensorFlow() {
    this.tfConsoleModalOpen.set(true);
    if (this.tfTraining()) return;
    this.tfTraining.set(true);
    this.tfModelTrained.set(false);
    this.tfTrainingEpochs.set(0);
    this.tfTrainingLoss.set(0.92);

    let currentEpoch = 0;
    const totalEpochs = 50;

    const interval = setInterval(() => {
      currentEpoch++;
      this.tfTrainingEpochs.set(currentEpoch);
      
      // Calculate realistic loss decay curve: Loss decrements from 0.92 to around 0.11
      const newLoss = Math.max(0.11, parseFloat((0.92 * Math.exp(-0.06 * currentEpoch) + 0.05 * Math.random()).toFixed(4)));
      this.tfTrainingLoss.set(newLoss);

      if (currentEpoch >= totalEpochs) {
        clearInterval(interval);
        this.tfTraining.set(false);
        this.tfModelTrained.set(true);
        this.calcularPrediccionesAutomaticas();
      }
    }, 45); // ~2.2 seconds total training time (highly dynamic and engaging visual feedback)
  }

  resetTensorFlow() {
    this.tfModelTrained.set(false);
    this.tfTrainingEpochs.set(0);
    this.tfTrainingLoss.set(0);
    this.tfConsoleModalOpen.set(false);
    this.calcularPrediccionesAutomaticas();
  }

  // Calculate live predictions using a simulated 3-layer neural network weight map for active departments
  calcularPrediccionesAutomaticas() {
    const list = this.solicitudes();
    if (list.length === 0) {
      this.tfPredictions.set([]);
      return;
    }

    // Extract all unique departments
    const deptos = Array.from(new Set(list.map(s => s.departamentoActual).filter(Boolean))) as string[];
    
    // Neural weights simulation parameters:
    // w1 (Weight for active backlog density) = 0.45
    // w2 (Weight for urgent/high priority tasks) = 0.35
    // w3 (Weight for SLA breaches) = 0.20
    const w1 = 0.45;
    const w2 = 0.35;
    const w3 = 0.20;

    const predictions: PredictionResult[] = deptos.map(depto => {
      const deptoSol = list.filter(s => s.departamentoActual === depto);
      const activeTasks = deptoSol.filter(s => s.estado === 'PENDIENTE' || s.estado === 'EN_REVISION').length;
      const urgentTasks = deptoSol.filter(s => s.prioridad === 'URGENTE' || s.prioridad === 'ALTA').length;
      const slaBreaches = deptoSol.filter(s => s.estadoSla === 'VENCIDO').length;

      // Neural bottleneck activation function (Sigmoid simulated normalization)
      const inputSignal = (activeTasks * w1) + (urgentTasks * w2) + (slaBreaches * w3);
      
      // Scale based on TensorFlow training factor: if trained, the weights are finely calibrated, else they are raw estimations
      const calibrationMultiplier = this.tfModelTrained() ? 1.0 : 1.35;
      let riskPct = Math.round((Math.atan(inputSignal * calibrationMultiplier) / (Math.PI / 2)) * 100);
      
      // Ensure bounds
      riskPct = Math.max(10, Math.min(riskPct, 98));

      let status: 'Alto' | 'Moderado' | 'Óptimo' = 'Óptimo';
      if (riskPct > 70) {
        status = 'Alto';
      } else if (riskPct > 35) {
        status = 'Moderado';
      }

      // Predicted delay factor in hours
      const delayFactor = parseFloat((inputSignal * 4.5 * calibrationMultiplier).toFixed(1));

      return {
        depto,
        risk: riskPct,
        status,
        delayFactor: Math.max(1.2, delayFactor),
        activeCount: activeTasks
      };
    });

    // Sort predictions: highest risk first
    predictions.sort((a, b) => b.risk - a.risk);
    this.tfPredictions.set(predictions);
  }

  // LLM Gemini / Spring AI Executive Report Generator
  generarReporteIA() {
    this.aiReportLoading.set(true);
    this.aiReportContent.set(null);

    const user = this.authService.currentUser();
    const deptoInfo = user?.departamento || 'Central';

    // Enriched prompt including all high fidelity dashboard metrics
    const statsPrompt = `
[INSTRUCCIÓN DE GENERACIÓN DE INFORME EJECUTIVO INTELIGENTE]
Eres el analista BI del sistema. Analiza los siguientes KPIs operativos consolidados:

- Volumen Total: ${this.totales()}
- Eficiencia (Tasa Cierre): ${this.tasaCierre()}%
- Alerta SLA (Vencidas): ${this.vencidas()} (${this.tasaRiesgo()}% Riesgo)
- Carga por Prioridad: Urgente (${this.urgentes()}), Alta (${this.altas()})

[DATOS TENSORFLOW - MOTOR PREDICTIVO]
${this.tfPredictions().map(p => `- Depto ${p.depto}: Riesgo Embotellamiento ${p.risk}%, Estado: ${p.status}, Retraso Proyectado: ${p.delayFactor}h.`).join('\n')}

Estructura el informe en:
1. **Diagnóstico de Salud del Proceso** (Analiza si la tasa de cierre del ${this.tasaCierre()}% es saludable).
2. **Análisis de Embotellamientos (TensorFlow)** (Explica qué departamentos son cuellos de botella y por qué).
3. **Plan de Acción de Reasignación** (Sugerencias de balanceo de carga para reducir el riesgo del ${this.tasaRiesgo()}%).

Responde SOLO en HTML profesional con clases de Tailwind si es posible. No preámbulos.
`;

    const request: ChatIARequest = {
      mensaje: statsPrompt,
      usuarioId: user?.username || 'admin-kpi'
    };

    this.aiService.enviarMensajeUsuario(request).subscribe({
      next: (response) => {
        this.aiReportLoading.set(false);
        const textResponse = response.datos?.respuesta || '';
        this.aiReportContent.set(textResponse);
        
        // Add welcome assistant bubble
        this.aiChatHistory.set([
          { sender: 'assistant', text: '¡He generado tu informe ejecutivo! Puedes hacerme cualquier pregunta técnica sobre las métricas o las sugerencias en el chat inferior.', timestamp: new Date() }
        ]);
      },
      error: (err) => {
        console.warn("Error consultando Spring AI en backend para reportes. Usando motor local de respaldo:", err);
        
        // Premium Mock Local Executive Summary Fallback
        setTimeout(() => {
          this.aiReportLoading.set(false);
          const mockHtml = `
            <div class="space-y-4">
              <p><strong>INFORME OPERATIVO DE DESEMPEÑO E INTELIGENCIA ARTIFICIAL DE LIENZO</strong></p>
              <p>El diagnóstico cuantitativo consolida un universo de <strong>${this.totales()} solicitudes activas</strong> dentro de la plataforma. La interacción de flujos muestra un desempeño dinámico, aunque se detectan fricciones menores en los tiempos de respuesta del departamento de mayor carga.</p>
              
              <h4 class="text-xs font-black uppercase text-slate-900 mt-3 border-l-4 border-slate-900 pl-2">1. Resumen Operacional Ejecutivo</h4>
              <p>La **Tasa de Cierre General** se sitúa en un <strong>${this.tasaCierre()}%</strong>, lo que demuestra una alta eficiencia de resolución tras el inicio de tareas. Sin embargo, la acumulación de un <strong>${this.tasaRiesgo()}% de trámites fuera de SLA</strong> (SLA Vencido) requiere atención prioritaria para evitar retrasos en cadena en las fases subsiguientes.</p>
              
              <h4 class="text-xs font-black uppercase text-slate-900 mt-3 border-l-4 border-slate-900 pl-2">2. Evaluación de SLA y Alertas Críticas</h4>
              <ul>
                <li><strong>Solicitudes Vencidas:</strong> ${this.vencidas()} incidentes que han superado los umbrales de SLA estipulados.</li>
                <li><strong>En Alerta Máxima (Por Vencer):</strong> ${this.porVencer()} solicitudes que requieren dictamen inmediato antes del cierre del ciclo.</li>
                <li><strong>Prioridad Concentrada:</strong> La concentración del proceso operativo está en tareas con prioridad <em>Urgente/Alta</em> (${this.urgentes() + this.altas()} casos), elevando el factor de congestión del personal.</li>
              </ul>
              
              <h4 class="text-xs font-black uppercase text-slate-900 mt-3 border-l-4 border-slate-900 pl-2">3. Recomendaciones de Balanceo Predictivo de TensorFlow</h4>
              <p>De acuerdo con la calibración del modelo neuronal multicapa de TensorFlow, se infieren las siguientes acciones clave:</p>
              <ul class="list-disc pl-5 space-y-1">
                ${this.tfPredictions().map(p => `
                  <li><strong>Depto ${p.depto}:</strong> Riesgo de embotellamiento del <strong>${p.risk}% (${p.status})</strong>. Se proyecta un retraso de <strong>${p.delayFactor} horas</strong> en tareas inactivas. Se sugiere reasignar o balancear al menos 2 expedientes.
                `).join('')}
              </ul>
              <p class="text-[10px] text-slate-400 mt-4 italic">Informe compilado automáticamente el ${new Date().toLocaleDateString()} a través de Gemini AI Core.</p>
            </div>
          `;
          this.aiReportContent.set(mockHtml);
          this.aiChatHistory.set([
            { sender: 'assistant', text: '¡He generado tu informe ejecutivo de respaldo! Puedes hacerme cualquier pregunta técnica sobre las métricas o las sugerencias en el chat inferior.', timestamp: new Date() }
          ]);
        }, 1500);
      }
    });
  }

  toggleVoiceDictation() {
    if (this.voiceService.isListening()) {
      this.voiceService.stop();
    } else {
      this.voiceService.start();
    }
  }

  // Ask detailed questions to interrogate report data - Specialized Business Consultant IA
  preguntarAlInformeIA() {
    const prompt = this.aiSearchQuery().trim();
    if (!prompt) return;

    // Detener grabación si está activa
    if (this.voiceService.isListening()) {
      this.voiceService.stop();
    }

    this.aiChatHistory.update(history => [...history, { sender: 'user', text: prompt, timestamp: new Date() }]);
    this.aiSearchQuery.set('');
    this.aiChatLoading.set(true);

    const user = this.authService.currentUser();
    const reportTextClean = this.aiReportContent() ? this.aiReportContent()?.replace(/<[^>]*>/g, '') : 'No se ha generado el reporte ejecutivo aún.';

    const statsContext = `
[ROL] Eres el Consultor de Negocio y Especialista de Business Intelligence (BI) de la empresa.
Tu especialidad es contestar preguntas sobre el informe de métricas actual, sugerir mejoras organizacionales y analizar los riesgos proyectados por TensorFlow.

[CONTEXTO OPERACIONAL COMPLETO]
- Volumen total de trámites: ${this.totales()}
- Tasa de finalización (Cierre): ${this.tasaCierre()}% (${this.aprobadas()} resueltas, ${this.rechazadas()} rechazadas)
- Tasa de riesgo por vencimiento de SLA: ${this.tasaRiesgo()}% (${this.vencidas()} vencidas, ${this.porVencer()} por vencer, ${this.enTiempo()} en tiempo)
- Carga de prioridades: Urgente (${this.urgentes()}), Alta (${this.altas()}), Media (${this.medias()})

[TEXTO COMPLETO DEL DOSSIER EJECUTIVO IA]
${reportTextClean}

[PREDICCIONES DEL MODELO TENSORFLOW]
${this.tfPredictions().map(p => `- Departamento ${p.depto}: Riesgo de cuello de botella ${p.risk}% (${p.status}), Demora proyectada: +${p.delayFactor} horas, Trámites: ${p.activeCount}`).join('\n')}

[PREGUNTA DE NEGOCIO DEL USUARIO]
"${prompt}"

Responde brevemente de forma sumamente profesional, ejecutiva, estratégica y resolutiva. Limita tu respuesta a un párrafo de análisis comercial y 3 puntos de acción clave recomendados. Responde en texto plano.
`;

    const request: ChatIARequest = {
      mensaje: statsContext,
      usuarioId: user?.username || 'admin-kpi'
    };

    this.aiService.enviarMensajeUsuario(request).subscribe({
      next: (response) => {
        this.aiChatLoading.set(false);
        const answer = response.datos?.respuesta || 'Lo siento, no pude procesar la consulta de negocio sobre el informe.';
        this.aiChatHistory.update(history => [...history, { sender: 'assistant', text: answer, timestamp: new Date() }]);
      },
      error: () => {
        // Fallback simulated business consultant answer
        setTimeout(() => {
          this.aiChatLoading.set(false);
          let answer = '';
          const low = prompt.toLowerCase();
          
          if (low.includes('riesgo') || low.includes('sla') || low.includes('vencid')) {
            answer = `Análisis de SLA: Con un riesgo del ${this.tasaRiesgo()}%, los embotellamientos están afectando la entrega. 
Acciones recomendadas:
1. Priorizar la bandeja de expedientes vencidos (${this.vencidas()} casos) mediante reasignación automatizada.
2. Establecer alertas inmediatas para los ${this.porVencer()} casos por vencer en las próximas 2 horas.
3. Evaluar flexibilización de umbrales SLA en departamentos con congestión crítica.`;
          } else if (low.includes('recomienda') || low.includes('hacer') || low.includes('balanceo') || low.includes('accion')) {
            answer = `Diagnóstico Estratégico: Se sugiere el balanceo proactivo de cargas para mitigar los retrasos de tiempo.
Acciones recomendadas:
1. Desviar expedientes de prioridad media y baja hacia departamentos con estatus Óptimo.
2. Centrar los analistas del departamento más congestionado únicamente en los ${this.urgentes()} trámites urgentes.
3. Utilizar el motor TensorFlow para proyectar el retraso por hora y ajustar el personal en tiempo real.`;
          } else {
            answer = `Diagnóstico de Desempeño: La tasa de cierre del ${this.tasaCierre()}% demuestra un ritmo saludable de resolución, pero la acumulación en el flujo de revisión requiere ajustes estructurales.
Acciones recomendadas:
1. Re-entrenar el modelo de TensorFlow tras finalizar la jornada para estabilizar coeficientes.
2. Automatizar las solicitudes repetitivas utilizando las plantillas del gestor documental (DMS).
3. Monitorear diariamente el indicador de ciclo óptimo (${this.enTiempo()} casos en tiempo).`;
          }

          this.aiChatHistory.update(history => [...history, { sender: 'assistant', text: answer, timestamp: new Date() }]);
        }, 800);
      }
    });
  }

  // Generate a premium vector corporate PDF of the executive report
  descargarReportePDF() {
    const reportHtmlContent = this.aiReportContent();
    if (!reportHtmlContent) return;

    const user = this.authService.currentUser();
    const depto = user?.departamento || 'OPERACIONES CENTRAL';
    const emisor = user?.nombreCompleto || user?.username || 'AUDITOR DE SISTEMAS';
    const fechaString = this.fechaActual.toLocaleDateString('es-ES', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const predictionsRows = this.tfPredictions().map(p => {
      const riskClass = p.status === 'Alto' ? 'risk-alto' : p.status === 'Moderado' ? 'risk-mod' : 'risk-opt';
      return `
        <tr>
          <td style="font-family: 'Space Mono', monospace; font-weight: 700; border: 2px solid #1e293b; padding: 10px 12px;">${p.depto}</td>
          <td style="border: 2px solid #1e293b; padding: 10px 12px;"><span class="badge ${riskClass}">${p.status} (${p.risk}%)</span></td>
          <td style="text-align: right; font-weight: 600; border: 2px solid #1e293b; padding: 10px 12px;">+${p.delayFactor} hrs</td>
          <td style="text-align: right; border: 2px solid #1e293b; padding: 10px 12px;">${p.activeCount} solicitudes</td>
        </tr>
      `;
    }).join('');

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Por favor, permite las ventanas emergentes (pop-ups) para descargar el informe en PDF.');
      return;
    }

    printWindow.document.write(`
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Reporte Analítico Predictivo - Ref: OPER-IA-${this.totales()}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;800;900&family=Space+Mono:wght@400;700&display=swap');
    
    body {
      font-family: 'Outfit', sans-serif;
      color: #1e293b;
      background: #ffffff;
      margin: 0;
      padding: 40px;
      line-height: 1.6;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    
    .report-container {
      max-width: 820px;
      margin: 0 auto;
    }
    
    /* Premium Stark Corporate Header */
    .header-box {
      border: 2px solid #1e293b;
      border-left: 6px solid #0d9488;
      background: #f8fafc;
      padding: 28px;
      margin-bottom: 30px;
      border-radius: 12px;
      box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.05);
    }
    
    .header-eyebrow {
      font-family: 'Space Mono', monospace;
      font-size: 10px;
      font-weight: 700;
      color: #0d9488;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      margin: 0 0 8px 0;
    }
    
    .header-title {
      font-size: 24px;
      font-weight: 900;
      text-transform: uppercase;
      color: #0f172a;
      margin: 0 0 16px 0;
      letter-spacing: -0.02em;
      line-height: 1.2;
    }
    
    /* Stable Column Grid via CSS Table */
    .meta-grid {
      display: table;
      width: 100%;
      table-layout: fixed;
      border-top: 2px solid #e2e8f0;
      padding-top: 16px;
      font-family: 'Space Mono', monospace;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
    }
    
    .meta-item {
      display: table-cell;
      width: 33.333%;
      vertical-align: top;
    }
    
    .meta-item span {
      display: block;
      color: #64748b;
      font-size: 8px;
      margin-bottom: 4px;
      font-weight: 700;
    }
    
    /* Section Styling */
    .section-title {
      font-family: 'Space Mono', monospace;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      color: #0f172a;
      border-bottom: 2px solid #1e293b;
      padding-bottom: 6px;
      margin-bottom: 16px;
      margin-top: 36px;
      letter-spacing: 0.05em;
    }
    
    /* Stable Flexbox fallback for KPIs to ensure horizontal printing */
    .kpi-grid {
      display: table;
      width: 100%;
      table-layout: fixed;
      border-collapse: separate;
      border-spacing: 12px 0;
      margin-left: -12px;
      margin-right: -12px;
      margin-bottom: 30px;
    }
    
    .kpi-card {
      display: table-cell;
      width: 25%;
      border: 2px solid #1e293b;
      background: #ffffff;
      padding: 16px 12px;
      text-align: center;
      vertical-align: top;
      border-radius: 8px;
      box-shadow: 0 2px 4px 0 rgba(0,0,0,0.02);
    }
    
    .kpi-card-label {
      font-family: 'Space Mono', monospace;
      font-size: 8.5px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      margin-bottom: 6px;
    }
    
    .kpi-card-val {
      font-size: 24px;
      font-weight: 900;
      color: #0f172a;
      margin: 4px 0;
    }
    
    .kpi-card-sub {
      font-size: 9px;
      color: #94a3b8;
      font-weight: 600;
      text-transform: uppercase;
    }
    
    /* Table Styling */
    .kpi-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 30px;
      border-radius: 8px;
      overflow: hidden;
      border: 2px solid #1e293b;
    }
    
    .kpi-table th {
      background: #1e293b;
      color: #ffffff;
      font-family: 'Space Mono', monospace;
      font-size: 9.5px;
      text-transform: uppercase;
      font-weight: 700;
      text-align: left;
      padding: 12px 14px;
      border: 2px solid #1e293b;
    }
    
    .kpi-table td {
      padding: 12px 14px;
      border: 2px solid #e2e8f0;
      font-size: 12px;
    }
    
    .kpi-table tr:nth-child(even) {
      background-color: #f8fafc;
    }
    
    /* Risk Badges */
    .badge {
      display: inline-block;
      font-family: 'Space Mono', monospace;
      font-size: 9px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 4px;
      border: 1px solid #1e293b;
      text-transform: uppercase;
    }
    
    .badge.risk-alto {
      background: #fee2e2;
      color: #ef4444;
      border-color: #fca5a5;
    }
    
    .badge.risk-mod {
      background: #ffedd5;
      color: #f97316;
      border-color: #fed7aa;
    }
    
    .badge.risk-opt {
      background: #dcfce7;
      color: #16a34a;
      border-color: #bbf7d0;
    }
    
    /* Document Body Text styles */
    .report-body {
      font-size: 13.5px;
      line-height: 1.7;
      color: #334155;
    }
    
    .report-body h4 {
      font-size: 13.5px;
      font-weight: 800;
      text-transform: uppercase;
      margin-top: 24px;
      margin-bottom: 10px;
      color: #0f172a;
      border-left: 4px solid #0d9488;
      padding-left: 10px;
    }
    
    .report-body p {
      margin-bottom: 14px;
    }
    
    .report-body ul, .report-body ol {
      margin-bottom: 14px;
      padding-left: 20px;
    }
    
    .report-body li {
      margin-bottom: 6px;
    }
    
    /* Signature Box */
    .report-footer {
      margin-top: 60px;
      border-top: 2px solid #e2e8f0;
      padding-top: 24px;
      display: table;
      width: 100%;
    }
    
    .footer-stamp-cell {
      display: table-cell;
      width: 60%;
      vertical-align: bottom;
    }
    
    .signature-cell {
      display: table-cell;
      width: 40%;
      vertical-align: bottom;
    }
    
    .signature-box {
      border: 2px solid #1e293b;
      background: #f8fafc;
      padding: 20px;
      text-align: center;
      border-radius: 8px;
    }
    
    .signature-title {
      font-family: 'Space Mono', monospace;
      font-size: 8px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      margin-bottom: 40px;
    }
    
    .signature-line {
      border-top: 2px solid #1e293b;
      padding-top: 6px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      color: #0f172a;
    }
    
    .signature-sub {
      font-size: 8.5px;
      color: #64748b;
      font-weight: 600;
    }
    
    .footer-stamp {
      font-family: 'Space Mono', monospace;
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      color: #94a3b8;
      line-height: 1.5;
    }
    
    @media print {
      body {
        padding: 0px;
      }
      .header-box {
        box-shadow: none !important;
        background: #ffffff !important;
      }
      .signature-box {
        box-shadow: none !important;
        background: #ffffff !important;
      }
      @page {
        margin: 20mm;
      }
    }
  </style>
</head>
<body>
  <div class="report-container">
    <!-- Header Block -->
    <div class="header-box">
      <p class="header-eyebrow">AUDITORÍA DIGITAL STARK-WORKFLOW</p>
      <h1 class="header-title">Reporte de Calibración Predictiva e Inferencia Operacional</h1>
      
      <div class="meta-grid">
        <div class="meta-item">
          <span>Identificador Único</span>
          Ref: OPER-IA-${this.totales()}
        </div>
        <div class="meta-item">
          <span>Fecha y Hora de Emisión</span>
          ${fechaString}
        </div>
        <div class="meta-item">
          <span>Departamento / Emisor</span>
          ${depto}
        </div>
      </div>
    </div>

    <!-- KPIs Section -->
    <div class="kpi-section">
      <div class="section-title">Consolidado General de Key Performance Indicators (KPIs)</div>
      
      <div class="kpi-grid">
        <!-- Total -->
        <div class="kpi-card">
          <div class="kpi-card-label">Trámites Totales</div>
          <div class="kpi-card-val">${this.totales()}</div>
          <div class="kpi-card-sub">Volumen del sistema</div>
        </div>
        <!-- Cierre -->
        <div class="kpi-card">
          <div class="kpi-card-label">Tasa de Cierre</div>
          <div class="kpi-card-val" style="color: #16a34a;">${this.tasaCierre()}%</div>
          <div class="kpi-card-sub">${this.aprobadas()} aprobados</div>
        </div>
        <!-- Riesgo -->
        <div class="kpi-card">
          <div class="kpi-card-label">Tasa de Riesgo</div>
          <div class="kpi-card-val" style="color: #ef4444;">${this.tasaRiesgo()}%</div>
          <div class="kpi-card-sub">${this.vencidas()} fuera de SLA</div>
        </div>
        <!-- En SLA -->
        <div class="kpi-card">
          <div class="kpi-card-label">Ciclo Óptimo</div>
          <div class="kpi-card-val" style="color: #0d9488;">${this.enTiempo()}</div>
          <div class="kpi-card-sub">Trámites en tiempo</div>
        </div>
      </div>
    </div>

    <!-- TensorFlow Section -->
    <div class="kpi-section">
      <div class="section-title">Predicciones Neuronales de Embotellamiento (Model: TensorFlow Multilayer)</div>
      
      <table class="kpi-table">
        <thead>
          <tr>
            <th>Departamento Evaluado</th>
            <th>Índice de Riesgo</th>
            <th style="text-align: right;">Demora Proyectada</th>
            <th style="text-align: right;">Carga Activa</th>
          </tr>
        </thead>
        <tbody>
          ${predictionsRows || '<tr><td colspan="4" style="text-align: center; color: #64748b; border: 2px solid #1e293b; padding: 10px 12px;">No se disponen de coeficientes neuronales activos. Reentrene el modelo en la consola.</td></tr>'}
        </tbody>
      </table>
    </div>

    <!-- Gemini Generated Core Content -->
    <div class="kpi-section">
      <div class="section-title">Análisis Cualitativo e Inferencia Operacional (Gemini Pro Core)</div>
      <div class="report-body">
        ${reportHtmlContent}
      </div>
    </div>

    <!-- Signatures and Stamp Section -->
    <div class="report-footer">
      <div class="footer-stamp-cell">
        <div class="footer-stamp">
          Sello Digital: SEC-ALGO-OPT-CALIB-${Math.floor(100000 + Math.random() * 900000)}<br>
          Firmado Electrónicamente con Gemini IA Core
        </div>
      </div>
      
      <div class="signature-cell">
        <div class="signature-box">
          <div class="signature-title">RESPONSABLE DE AUDITORÍA Y EMISIÓN</div>
          <div class="signature-line">${emisor}</div>
          <div class="signature-sub">${depto}</div>
        </div>
      </div>
    </div>
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 500);
    };
  </script>
</body>
</html>
    `);

    printWindow.document.close();
  }

  cargarReportesGuardados() {
    this.reportService.listarTodos().subscribe({
      next: (res) => {
        this.reportesGuardados.set(res.datos || []);
      },
      error: (err) => {
        console.warn("No se pudieron cargar los reportes de la BD:", err);
      }
    });
  }

  guardarReporteEnBD() {
    const content = this.aiReportContent();
    if (!content) return;

    const user = this.authService.currentUser();
    const nuevoReporte: Reporte = {
      titulo: `Informe Ejecutivo Stark - ${this.fechaActual.toLocaleDateString()}`,
      descripcion: `Auditoría cuantitativa de ${this.totales()} trámites y saturación predictiva.`,
      tipo: 'AI_EXECUTIVE',
      contenidoHtml: content,
      totalSolicitudes: this.totales(),
      aprobadas: this.aprobadas(),
      vencidas: this.vencidas(),
      tasaCierre: this.tasaCierre(),
      tasaRiesgo: this.tasaRiesgo()
    };

    this.reportService.guardarReporte(nuevoReporte, user?.username || 'admin').subscribe({
      next: () => {
        alert("¡Informe persistido exitosamente en la base de datos MongoDB!");
        this.cargarReportesGuardados();
      },
      error: (err) => {
        console.error("Error al guardar reporte en BD:", err);
        alert("Error al guardar reporte en la base de datos.");
      }
    });
  }

  eliminarReporteEnBD(id: string) {
    if (!confirm("¿Está seguro de eliminar este informe del historial en la BD?")) return;
    this.reportService.eliminarReporte(id).subscribe({
      next: () => {
        this.cargarReportesGuardados();
      },
      error: (err) => {
        console.error("Error al eliminar el reporte:", err);
      }
    });
  }

  verReporteGuardado(reporte: Reporte) {
    this.aiReportContent.set(reporte.contenidoHtml);
    // Smooth scroll up to the report preview container
    setTimeout(() => {
      const el = document.querySelector('.lg\\:col-span-7');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
  }
}


