import { RealEstateEditor } from '../../editor';
import type { RealEstateEditorProps } from '../../editor';

export default function OperationDetailPage(props: RealEstateEditorProps) {
  return <RealEstateEditor {...props} section="operations" isNew={false} />;
}
