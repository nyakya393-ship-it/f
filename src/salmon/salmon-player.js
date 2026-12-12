export function salmonMembers(coop){return [coop?.myResult,...(coop?.memberResults||[])].filter(Boolean);}
export function salmonPlayerStats(member){return {gold:member?.goldenDeliverCount??null,red:member?.deliverCount??null,deaths:member?.rescuedCount??null,rescues:member?.rescueCount??null};}
