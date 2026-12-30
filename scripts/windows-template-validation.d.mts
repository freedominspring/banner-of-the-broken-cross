export interface RenderedTemplateReview {
  passed: true;
  version: string;
  resourceDirectoryCount: number;
  unexpandedFields: 0;
}
export function validateRenderedDesktopTemplate(text: string, version: string): RenderedTemplateReview;
