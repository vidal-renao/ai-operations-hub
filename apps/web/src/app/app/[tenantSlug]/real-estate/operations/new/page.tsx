import { RealEstateEditor } from '../../editor';
import type { RealEstateEditorProps } from '../../editor';

export default function NewOperationPage(props: RealEstateEditorProps) {
  return <RealEstateEditor {...props} section="operations" isNew />;
}
