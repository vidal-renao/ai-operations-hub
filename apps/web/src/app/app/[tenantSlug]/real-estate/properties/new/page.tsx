import { RealEstateEditor } from '../../editor';
import type { RealEstateEditorProps } from '../../editor';

export default function NewPropertyPage(props: RealEstateEditorProps) {
  return <RealEstateEditor {...props} section="properties" isNew />;
}
