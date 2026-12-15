import { RealEstateEditor } from '../../editor';
import type { RealEstateEditorProps } from '../../editor';

export default function NewVisitPage(props: RealEstateEditorProps) {
  return <RealEstateEditor {...props} section="visits" isNew />;
}
