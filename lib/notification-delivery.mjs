export function notificationDelivery(kind,role){return kind==='announcement'&&['participant','judge'].includes(role)?'system':'in-site';}
