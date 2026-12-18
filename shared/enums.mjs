/** Domain vocabulary shared by backend services and frontend configuration. */

export const CASE_STATUSES = ['planning', 'awaiting_material', 'in_analysis', 'in_review', 'suspended', 'completed', 'archived'];
export const PRIORITIES = ['low', 'medium', 'high', 'critical'];
export const CLAIM_CLASSES = ['observed', 'reported', 'inference', 'hypothesis', 'assessment', 'conclusion'];
export const EVIDENCE_STANCES = ['supports', 'contradicts', 'partially_supports', 'contextualizes', 'unrelated', 'insufficient'];
export const HYPOTHESIS_STANCES = ['favors', 'against', 'neutral', 'not_applicable'];
export const ENTITY_TYPES = ['person', 'organization', 'company', 'domain', 'website', 'address', 'document', 'account', 'event', 'asset', 'location', 'other'];
export const SOURCE_TYPES = ['public_document', 'report', 'article', 'book', 'academic', 'statement', 'provided_file', 'database', 'spreadsheet', 'administrative_record', 'document_capture', 'journalism', 'multimedia', 'other'];
export const EVENT_PRECISION = ['exact', 'day', 'month', 'year', 'range', 'approximate', 'unknown'];
export const CONFIDENCE_LEVELS = ['unknown', 'low', 'medium', 'high'];
