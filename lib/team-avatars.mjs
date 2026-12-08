export const TEAM_AVATARS=[
  {id:'cat',name:'Coder Cat',src:'/avatars/cat.png'},
  {id:'corgi',name:'Cyber Corgi',src:'/avatars/corgi.png'},
  {id:'fox',name:'Winking Fox',src:'/avatars/fox.png'},
  {id:'panda',name:'Dev Panda',src:'/avatars/panda.png'},
  {id:'bunny',name:'Peace Bunny',src:'/avatars/bunny.png'},
  {id:'penguin',name:'Scarf Penguin',src:'/avatars/penguin.png'},
  {id:'owl',name:'Scholar Owl',src:'/avatars/owl.png'},
  {id:'bear',name:'Beats Bear',src:'/avatars/bear.png'},
  {id:'tiger',name:'Byte Tiger',src:'/avatars/tiger.png'},
  {id:'wolf',name:'Focus Wolf',src:'/avatars/wolf.png'},
  {id:'deer',name:'Leaf Deer',src:'/avatars/deer.png'},
  {id:'squirrel',name:'Acorn Squirrel',src:'/avatars/squirrel.png'},
  {id:'koala',name:'Tablet Koala',src:'/avatars/koala.png'},
  {id:'dolphin',name:'Wave Dolphin',src:'/avatars/dolphin.png'},
  {id:'frog',name:'Clover Frog',src:'/avatars/frog.png'},
  {id:'cheetah',name:'Spark Cheetah',src:'/avatars/cheetah.png'},
  {id:'elephant',name:'Audio Elephant',src:'/avatars/elephant.png'},
  {id:'giraffe',name:'Specs Giraffe',src:'/avatars/giraffe.png'},
  {id:'hippo',name:'Joy Hippo',src:'/avatars/hippo.png'},
  {id:'raccoon',name:'Hacker Raccoon',src:'/avatars/raccoon.png'},
];

export const DEFAULT_TEAM_AVATAR='cat';

const avatarById=new Map(TEAM_AVATARS.map(avatar=>[avatar.id,avatar]));

export const TEAM_AVATAR_IDS=TEAM_AVATARS.map(avatar=>avatar.id);

export function isValidTeamAvatar(id){
  return typeof id==='string'&&avatarById.has(id);
}

export function getTeamAvatar(id){
  if(typeof id==='string'&&avatarById.has(id)) return avatarById.get(id);
  return avatarById.get(DEFAULT_TEAM_AVATAR);
}
