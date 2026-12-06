import { requireSeller } from '@/lib/auth';
import { SettingsForm } from './SettingsForm';
export default async function SellerSettings() {
  const { seller } = await requireSeller();
  return (<><h1>Shop settings</h1><SettingsForm s={seller} /></>);
}
