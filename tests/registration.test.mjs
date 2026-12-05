import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRegistration,registrationError} from '../lib/registration-validation.mjs';
const member={name:'Test Participant',email:'test@example.com',phone:'9876543210',college:'College',department:'CSE',year:'2',roll:'1001'};
test('invalid phone gets exact member field error',()=>{const r=validateRegistration({name:'Team',kind:'team',members:[member,{...member,email:'other@example.com',phone:'jnbj'}]});assert.equal(r.ok,false);assert.match(r.fields['members.1.phone'],/mobile number/);});
test('valid member phone and email are normalized',()=>{const r=validateRegistration({name:'Team',kind:'individual',members:[{...member,email:'TEST@EXAMPLE.COM',phone:'+91 98765 43210'}]});assert.equal(r.ok,true);assert.equal(r.data.members[0].email,'test@example.com');assert.equal(r.data.members[0].phone,'+919876543210');});
test('duplicate team emails are rejected before database call',()=>{const r=validateRegistration({name:'Team',kind:'team',members:[member,{...member,email:'TEST@EXAMPLE.COM'}]});assert.equal(r.ok,false);assert.match(r.fields['members.1.email'],/unique email/);});
test('duplicate registration returns readable message',()=>assert.match(registrationError({code:'23505',message:'duplicate key violates unique constraint "team_member_email"'}),/another team/));
