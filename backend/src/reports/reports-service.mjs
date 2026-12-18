import { AppError } from '../core/errors.mjs';
import { hashObject } from '../store/hash-chain.mjs';
import { renderMarkdown, escapeHtml } from '../../../shared/markdown.mjs';

/**
 * Template-driven report generation with immutable, hash-sealed snapshots.
 * A snapshot never changes after issuance; regenerating creates a new one.
 */
export const REPORT_TEMPLATES = [
  { id: 'executive', name: 'Executivo', sections: ['summary', 'entities', 'conclusions'] },
  { id: 'analytical', name: 'Analítico', sections: ['summary', 'claims', 'hypotheses', 'gaps', 'conclusions'] },
  { id: 'osint_research', name: 'Pesquisa OSINT', sections: ['summary', 'sources', 'timeline', 'claims'] },
  { id: 'due_diligence', name: 'Due diligence documental', sections: ['summary', 'sources', 'evidence', 'entities'] },
  { id: 'entity', name: 'Entidade', sections: ['entities', 'relationships'] },
  { id: 'relationships', name: 'Relacionamentos', sections: ['relationships', 'entities'] },
  { id: 'chronology', name: 'Cronologia', sections: ['timeline'] },
  { id: 'evidence', name: 'Evidências', sections: ['evidence', 'sources'] },
  { id: 'source_comparison', name: 'Comparação de fontes', sections: ['sources', 'claims'] },
  { id: 'hypotheses', name: 'Hipóteses', sections: ['hypotheses', 'claims'] },
  { id: 'inconsistencies', name: 'Inconsistências', sections: ['gaps', 'claims'] },
  { id: 'gaps', name: 'Lacunas', sections: ['gaps'] },
  { id: 'methodology', name: 'Metodologia', sections: ['summary'] },
  { id: 'audit', name: 'Auditoria', sections: ['summary', 'evidence'] },
];

const APP_SECTION_TITLES = {
  summary: 'Resumo e identificação',
  sources: 'Fontes',
  evidence: 'Evidências',
  entities: 'Entidades',
  relationships: 'Relacionamentos',
  timeline: 'Cronologia',
  claims: 'Afirmações e matriz de evidências',
  hypotheses: 'Hipóteses concorrentes',
  gaps: 'Contradições e lacunas sugeridas',
  conclusions: 'Conclusões',
};

export class ReportsService {
  constructor({ store, audit = null, appVersion = '0.0.0' }) {
    this.store = store;
    this.audit = audit;
    this.appVersion = appVersion;
  }

  _collect(caseId) {
    const kase = this.store.get('cases', caseId);
    if (!kase) throw new AppError('NOT_FOUND', 'Caso não encontrado.', { status: 404 });
    const byCase = (collection, extra = {}) => this.store.list(collection, { filter: { caseIds: { $contains: caseId }, ...extra }, limit: 1000 }).items;
    const notes = byCase('notes').map((n) => ({ ...n, content: n.content ?? '' }));
    const claims = byCase('claims');
    const claimLinks = claims.flatMap((claim) =>
      this.store.list('claim_evidence', { filter: { claimId: claim.id }, limit: 1000 }).items.map((l) => ({ ...l, claimId: claim.id })),
    );
    const hypotheses = byCase('hypotheses');
    const hypothesisLinks = hypotheses.flatMap((h) =>
      this.store.list('hypothesis_evidence', { filter: { hypothesisId: h.id }, limit: 1000 }).items.map((l) => ({ ...l, hypothesisId: h.id })),
    );
    return {
      case: kase,
      sources: byCase('sources'),
      evidence: byCase('evidence'),
      entities: byCase('entities'),
      relationships: byCase('relationships'),
      events: this.store.list('events', { filter: { caseIds: { $contains: caseId } }, sort: { field: 'startAt', dir: 'asc' }, limit: 1000 }).items,
      notes,
      datasets: byCase('datasets'),
      claims,
      claimLinks,
      hypotheses,
      hypothesisLinks,
    };
  }

  generate({ caseId, templateId, title }) {
    const template = REPORT_TEMPLATES.find((t) => t.id === templateId);
    if (!template) throw new AppError('VALIDATION', `Modelo de relatório desconhecido: ${templateId}`);
    if (!title?.trim()) throw new AppError('VALIDATION', 'Informe um título para o relatório.');
    const data = this._collect(caseId);
    const refs = {
      sources: new Map(data.sources.map((s, i) => [s.id, `S${i + 1}`])),
      evidence: new Map(data.evidence.map((e, i) => [e.id, `E${i + 1}`])),
      entities: new Map(data.entities.map((e, i) => [e.id, `N${i + 1}`])),
      claims: new Map(data.claims.map((c, i) => [c.id, `C${i + 1}`])),
      hypotheses: new Map(data.hypotheses.map((h, i) => [h.id, `H${i + 1}`])),
    };
    const references = [
      ...data.sources.map((s) => ({ label: refs.sources.get(s.id), collection: 'sources', id: s.id, title: s.title })),
      ...data.evidence.map((e) => ({ label: refs.evidence.get(e.id), collection: 'evidence', id: e.id, title: e.title, sha256: e.storedSha256 })),
      ...data.entities.map((e) => ({ label: refs.entities.get(e.id), collection: 'entities', id: e.id, title: e.name })),
      ...data.claims.map((c) => ({ label: refs.claims.get(c.id), collection: 'claims', id: c.id, title: c.text.slice(0, 120) })),
      ...data.hypotheses.map((h) => ({ label: refs.hypotheses.get(h.id), collection: 'hypotheses', id: h.id, title: h.title })),
    ];
    const generatedAt = new Date().toISOString();
    const lines = [];
    lines.push(`# ${title.trim()}`, '');
    lines.push(`> Modelo: ${template.name} · Caso: ${data.case.title} · Gerado em ${generatedAt} · OSINTDawn v${this.appVersion}`, '');
    for (const section of template.sections) {
      lines.push(`## ${APP_SECTION_TITLES[section]}`, '');
      if (section === 'summary') {
        lines.push(`- Caso: **${data.case.title}** (${data.case.status})`);
        if (data.case.question) lines.push(`- Pergunta central: ${data.case.question}`);
        if (data.case.objective) lines.push(`- Objetivo: ${data.case.objective}`);
        lines.push(`- Fontes: ${data.sources.length} · Evidências: ${data.evidence.length} · Entidades: ${data.entities.length} · Afirmações: ${data.claims.length} · Hipóteses: ${data.hypotheses.length}`);
        lines.push('');
      }
      if (section === 'sources') {
        if (!data.sources.length) lines.push('_Nenhuma fonte associada._');
        for (const s of data.sources) lines.push(`- [${refs.sources.get(s.id)}] ${s.title}${s.publisher ? ` — ${s.publisher}` : ''}${s.author ? ` (${s.author})` : ''} · tipo: ${s.type} · confiabilidade: ${s.reliability}`);
        lines.push('');
      }
      if (section === 'evidence') {
        if (!data.evidence.length) lines.push('_Nenhuma evidência associada._');
        for (const e of data.evidence) {
          lines.push(`- [${refs.evidence.get(e.id)}] ${e.title} (\`${e.originalName}\`) · ${e.mime} · ${e.size} bytes · SHA-256 \`${e.storedSha256}\``);
        }
        lines.push('');
      }
      if (section === 'entities') {
        if (!data.entities.length) lines.push('_Nenhuma entidade associada._');
        for (const e of data.entities) lines.push(`- [${refs.entities.get(e.id)}] ${e.name} (${e.type})${e.description ? ` — ${e.description}` : ''}`);
        lines.push('');
      }
      if (section === 'relationships') {
        if (!data.relationships.length) lines.push('_Nenhum relacionamento associado._');
        for (const r of data.relationships) {
          lines.push(`- ${r.fromCollection}/${r.fromId} → ${r.toCollection}/${r.toId} · ${r.kind} · ${r.status} · confiança: ${r.confidence}`);
        }
        lines.push('');
      }
      if (section === 'timeline') {
        if (!data.events.length) lines.push('_Nenhum evento associado._');
        for (const ev of data.events) lines.push(`- ${ev.startAt}${ev.endAt ? ` → ${ev.endAt}` : ''} · ${ev.title} (precisão: ${ev.precision}, confiança: ${ev.confidence})`);
        lines.push('');
      }
      if (section === 'claims') {
        if (!data.claims.length) lines.push('_Nenhuma afirmação registrada._');
        for (const c of data.claims) {
          lines.push(`- [${refs.claims.get(c.id)}] (${c.classification}, confiança ${c.confidence}) ${c.text}`);
          for (const link of data.claimLinks.filter((l) => l.claimId === c.id)) {
            const label = refs.evidence.get(link.evidenceId) ?? link.evidenceId;
            lines.push(`  - ${link.stance} [${label}]: ${link.justification}`);
          }
        }
        lines.push('');
      }
      if (section === 'hypotheses') {
        if (!data.hypotheses.length) lines.push('_Nenhuma hipótese registrada._');
        for (const h of data.hypotheses) {
          lines.push(`- [${refs.hypotheses.get(h.id)}] ${h.title} (${h.status}, confiança ${h.confidence})`);
          for (const link of data.hypothesisLinks.filter((l) => l.hypothesisId === h.id)) {
            const label = refs.evidence.get(link.evidenceId) ?? link.evidenceId;
            lines.push(`  - ${link.stance} (${link.weight}) [${label}]: ${link.justification}`);
          }
        }
        lines.push('');
      }
      if (section === 'gaps') {
        const contradictions = data.claimLinks.filter((l) => l.stance === 'contradicts');
        lines.push('_Sugestões automáticas para revisão humana; o sistema não decide qual fonte é verdadeira._', '');
        if (!contradictions.length) lines.push('- Nenhuma contradição registrada explicitamente.');
        for (const c of contradictions) lines.push(`- Afirmação ${refs.claims.get(c.claimId)} contradita por ${refs.evidence.get(c.evidenceId)}: ${c.justification}`);
        const unlinked = data.claims.filter((c) => !data.claimLinks.some((l) => l.claimId === c.id));
        for (const c of unlinked) lines.push(`- Lacuna: afirmação ${refs.claims.get(c.id)} ainda sem evidência vinculada.`);
        lines.push('');
      }
      if (section === 'conclusions') {
        lines.push('As conclusões analíticas são de responsabilidade do analista humano. Este relatório organiza elementos e referências; não automatiza julgamentos.', '');
      }
    }
    if (data.notes.length) {
      lines.push('## Notas do caso', '');
      for (const note of data.notes) {
        lines.push(`### ${note.title}`, '', note.content, '');
      }
    }
    lines.push('## Limitações', '');
    lines.push('- Hashes comprovam correspondência entre bytes armazenados e uma referência; não atestam autenticidade, licitude ou veracidade da fonte.');
    lines.push('- Carimbos de tempo de máquina local não são atestação temporal independente.');
    lines.push('- Este documento auxilia a rastreabilidade; não garante admissibilidade jurídica.');
    lines.push('');
    lines.push('## Referências', '');
    for (const ref of references) {
      lines.push(`- [${ref.label}] ${ref.collection}/${ref.id}${ref.sha256 ? ` · SHA-256 \`${ref.sha256}\`` : ''}${ref.title ? ` · ${ref.title}` : ''}`);
    }
    const content = `${lines.join('\n')}\n`;
    const dataHash = hashObject(data);
    const manifestHash = hashObject({ dataHash, templateId, references, appVersion: this.appVersion });

    return this.store.transaction((tx) => {
      const report = tx.insert('reports', { title: title.trim(), caseIds: [caseId], templateId, status: 'issued' });
      const snapshot = tx.insert('report_snapshots', {
        reportId: report.id,
        templateId,
        generatedAt,
        appVersion: this.appVersion,
        dataHash,
        manifestHash,
        content,
        format: 'markdown',
        citationCount: references.length,
        references,
      });
      const updated = tx.update('reports', report.id, { lastSnapshotId: snapshot.id });
      this.audit?.append({ action: 'reports.issued', objectCollection: 'reports', objectId: report.id }, { tx });
      return { report: updated, snapshot };
    });
  }

  list(opts = {}) {
    return this.store.list('reports', opts);
  }

  snapshots(reportId) {
    return this.store.list('report_snapshots', { filter: { reportId }, sort: { field: 'generatedAt', dir: 'desc' }, limit: 1000 });
  }

  exportSnapshot(snapshotId, format = 'markdown') {
    const snapshot = this.store.get('report_snapshots', snapshotId);
    if (!snapshot) throw new AppError('NOT_FOUND', 'Snapshot não encontrado.', { status: 404 });
    const references = snapshot.references ?? [];
    if (format === 'markdown') return snapshot.content;
    if (format === 'json') {
      return JSON.stringify(
        {
          snapshot: {
            id: snapshot.id,
            reportId: snapshot.reportId,
            templateId: snapshot.templateId,
            generatedAt: snapshot.generatedAt,
            dataHash: snapshot.dataHash,
            manifestHash: snapshot.manifestHash,
            citationCount: snapshot.citationCount,
          },
          references,
          content: snapshot.content,
        },
        null,
        2,
      );
    }
    if (format === 'html') {
      const body = renderMarkdown(snapshot.content);
      return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OSINTDawn — Relatório</title>
<style>
body{font-family:system-ui,sans-serif;max-width:52rem;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#0b1730;background:#fff}
table{border-collapse:collapse}th,td{border:1px solid #ccd;padding:.35rem .6rem}
code{background:#f2f4f8;padding:.1rem .3rem;border-radius:3px}
blockquote{border-left:3px solid #245bff;margin-left:0;padding-left:1rem;color:#334}
</style>
</head>
<body>
${body}
<hr>
<p><small>Snapshot ${escapeHtml(snapshot.id)} · dataHash ${escapeHtml(snapshot.dataHash)} · manifestHash ${escapeHtml(snapshot.manifestHash)}</small></p>
</body>
</html>`;
    }
    throw new AppError('VALIDATION', `Formato de exportação não suportado: ${format}`);
  }
}
