import { RealEstateListing } from '../listing';
import type { RealEstateListProps } from '../listing';

export default function PropertiesPage(props: RealEstateListProps) {
  return <RealEstateListing {...props} section="properties" />;
}
