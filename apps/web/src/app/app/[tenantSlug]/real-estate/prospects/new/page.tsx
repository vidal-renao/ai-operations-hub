import { RealEstateEditor } from '../../editor';
import type { RealEstateEditorProps } from '../../editor';

export default function NewProspectPage(props: RealEstateEditorProps) {
  return <RealEstateEditor {...props} section="prospects" isNew />;
}
