import { RealEstateEditor } from '../../editor';
import type { RealEstateEditorProps } from '../../editor';

export default function OfferDetailPage(props: RealEstateEditorProps) {
  return <RealEstateEditor {...props} section="offers" isNew={false} />;
}
