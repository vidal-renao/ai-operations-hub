import { RealEstateEditor } from '../../editor';
import type { RealEstateEditorProps } from '../../editor';

export default function NewOfferPage(props: RealEstateEditorProps) {
  return <RealEstateEditor {...props} section="offers" isNew />;
}
