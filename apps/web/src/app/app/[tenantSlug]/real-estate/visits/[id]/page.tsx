import { RealEstateEditor } from '../../editor';
import type { RealEstateEditorProps } from '../../editor';

export default function VisitDetailPage(props: RealEstateEditorProps) {
  return <RealEstateEditor {...props} section="visits" isNew={false} />;
}
