import { CASE_STATUSES, ENTITY_TYPES, PRIORITIES, SOURCE_TYPES } from '../../../shared/enums.mjs';

const options = (values, labels = {}) => values.map((value) => ({ value, label: labels[value] ?? value }));

const CASE_STATUS_LABELS = {
  planning: 'Planejamento',
  awaiting_material: 'Aguardando material',
  in_analysis: 'Em análise',
  in_review: 'Em revisão',
  suspended: 'Suspenso',
  completed: 'Concluído',
  archived: 'Arquivado',
};

const PRIORITY_LABELS = { low: 'Baixa', medium: 'Média', high: 'Alta', critical: 'Crítica' };

const ENTITY_TYPE_LABELS = {
  person: 'Pessoa',
  organization: 'Organização',
  company: 'Empresa',
  domain: 'Domínio',
  website: 'Website',
  address: 'Endereço',
  document: 'Documento',
  account: 'Conta/identificador',
  event: 'Evento',
  asset: 'Ativo',
  location: 'Local',
  other: 'Outro',
};

export const CASES_CONFIG = {
  collection: 'cases',
  title: 'Casos',
  subtitle: 'Unidade de trabalho: pergunta, escopo, finalidade, prazos e retenção.',
  labelField: 'title',
  columns: [
    { key: 'code', label: 'Código' },
    { key: 'title', label: 'Título' },
    { key: 'status', label: 'Status' },
    { key: 'priority', label: 'Prioridade' },
    { key: 'reviewAt', label: 'Revisão' },
  ],
  fields: [
    { key: 'title', label: 'Título', type: 'text', required: true },
    { key: 'code', label: 'Código' },
    { key: 'status', label: 'Status', type: 'select', options: options(CASE_STATUSES, CASE_STATUS_LABELS) },
    { key: 'priority', label: 'Prioridade', type: 'select', options: options(PRIORITIES, PRIORITY_LABELS) },
    { key: 'description', label: 'Descrição', type: 'textarea' },
    { key: 'question', label: 'Pergunta central', type: 'textarea' },
    { key: 'objective', label: 'Objetivo', type: 'textarea' },
    { key: 'purpose', label: 'Finalidade', type: 'textarea', hint: 'Por que os dados são necessários (minimização).' },
    { key: 'legalBasis', label: 'Base legal referenciada', type: 'textarea' },
    { key: 'scopeIncluded', label: 'Escopo incluído', type: 'textarea' },
    { key: 'scopeExcluded', label: 'Escopo excluído', type: 'textarea' },
    { key: 'methodology', label: 'Metodologia', type: 'textarea' },
    { key: 'limitations', label: 'Limitações', type: 'textarea' },
    { key: 'owner', label: 'Responsável local' },
    { key: 'openedAt', label: 'Abertura', type: 'datetime' },
    { key: 'dueAt', label: 'Prazo', type: 'datetime' },
    { key: 'reviewAt', label: 'Revisão prevista', type: 'datetime' },
    { key: 'retentionUntil', label: 'Reter até', type: 'datetime' },
    { key: 'notes', label: 'Observações', type: 'textarea' },
  ],
};

export const SOURCES_CONFIG = {
  collection: 'sources',
  title: 'Fontes',
  subtitle: 'Proveniência bibliográfica e documental. URLs são referência textual e nunca acessadas.',
  labelField: 'title',
  columns: [
    { key: 'title', label: 'Título' },
    { key: 'type', label: 'Tipo' },
    { key: 'publisher', label: 'Publicador' },
    { key: 'publishedAt', label: 'Publicado' },
    { key: 'reliability', label: 'Confiabilidade' },
  ],
  fields: [
    { key: 'title', label: 'Título', type: 'text', required: true },
    { key: 'type', label: 'Tipo', type: 'select', options: options(SOURCE_TYPES) },
    { key: 'url', label: 'URL documental', hint: 'Armazenada como texto; nunca visitada automaticamente.' },
    { key: 'author', label: 'Autor' },
    { key: 'publisher', label: 'Publicador' },
    { key: 'institution', label: 'Instituição' },
    { key: 'isbn', label: 'ISBN' },
    { key: 'issn', label: 'ISSN' },
    { key: 'doi', label: 'DOI' },
    { key: 'publishedAt', label: 'Data de publicação', type: 'datetime' },
    { key: 'obtainedAt', label: 'Obtida em', type: 'datetime' },
    { key: 'language', label: 'Idioma' },
    { key: 'kind', label: 'Natureza', type: 'select', options: options(['primary', 'secondary', 'undetermined'], { primary: 'Primária', secondary: 'Secundária', undetermined: 'Indeterminada' }) },
    { key: 'reliability', label: 'Confiabilidade', type: 'select', options: options(['unknown', 'low', 'medium', 'high'], { unknown: 'Desconhecida', low: 'Baixa', medium: 'Média', high: 'Alta' }) },
    { key: 'caseIds', label: 'Casos vinculados', type: 'refMulti', collection: 'cases', labelField: 'title' },
    { key: 'method', label: 'Método de obtenção', type: 'textarea' },
    { key: 'limitations', label: 'Limitações', type: 'textarea' },
    { key: 'notes', label: 'Observações', type: 'textarea' },
  ],
};

export const ENTITIES_CONFIG = {
  collection: 'entities',
  title: 'Entidades',
  subtitle: 'Pessoas, organizações, locais e outros objetos nomeados. Mesclagem apenas manual.',
  labelField: 'name',
  columns: [
    { key: 'name', label: 'Nome' },
    { key: 'type', label: 'Tipo' },
    { key: 'confidence', label: 'Confiança' },
    { key: 'status', label: 'Status' },
  ],
  fields: [
    { key: 'name', label: 'Nome canônico', type: 'text', required: true },
    { key: 'type', label: 'Tipo', type: 'select', options: options(ENTITY_TYPES, ENTITY_TYPE_LABELS) },
    { key: 'description', label: 'Descrição', type: 'textarea' },
    { key: 'aliases', label: 'Aliases', type: 'list', hint: 'Separados por vírgula.' },
    { key: 'identifiers', label: 'Identificadores', type: 'json', hint: 'Lista JSON de {type, value, source}.' },
    { key: 'attributes', label: 'Atributos', type: 'json', hint: 'Objeto JSON com proveniência por atributo.' },
    { key: 'caseIds', label: 'Casos vinculados', type: 'refMulti', collection: 'cases', labelField: 'title' },
    { key: 'confidence', label: 'Confiança', type: 'select', options: options(['unknown', 'low', 'medium', 'high'], { unknown: 'Desconhecida', low: 'Baixa', medium: 'Média', high: 'Alta' }) },
    { key: 'status', label: 'Status', type: 'select', options: options(['active', 'merged', 'archived'], { active: 'Ativa', merged: 'Mesclada', archived: 'Arquivada' }) },
  ],
};
