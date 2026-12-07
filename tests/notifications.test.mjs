import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationDelivery} from '../lib/notification-delivery.mjs';
import {workspaceTables} from '../lib/workspace-queries.mjs';
test('only published announcement notices use system delivery for participants and judges',()=>{for(const role of ['participant','judge'])assert.equal(notificationDelivery('announcement',role),'system');assert.equal(notificationDelivery('announcement','admin'),'in-site');for(const role of ['admin','judge','participant'])assert.equal(notificationDelivery('activity',role),'in-site');});
test('judge can open announcements from notification center',()=>assert.ok(workspaceTables('judge','announcements').includes('announcements')));
