import {beforeEach,expect,it,vi} from 'vitest';
import {readEventPage} from './eventRead';
import {queryChain} from './currentWorldRead';
vi.mock('./currentWorldRead',()=>({queryChain:vi.fn()}));
const type='0x2::event::Thing';
const node=(n:number)=>({sequenceNumber:n,timestamp:'2026-12-02T12:00:00Z',transaction:{digest:'tx'+n},sender:{address:'0x1'},contents:{type:{repr:type},json:{kind:{'@variant':'A'},amount:'9007199254740993'}}});
beforeEach(()=>vi.resetAllMocks());
it('reverses descending pages and retains integers and legacy enum aliases',async()=>{
 vi.mocked(queryChain).mockResolvedValue({events:{nodes:[node(1),node(2)],pageInfo:{hasPreviousPage:true,startCursor:'next'}}});
 const p=await readEventPage(type,null,2,true);expect(p.data.map(e=>e.id.eventSeq)).toEqual(['2','1']);expect(p.data[0].parsedJson.amount).toBe('9007199254740993');expect(p.data[0].parsedJson.kind.variant).toBe('A');expect(p.nextCursor?.graphql).toBe('next');
});
it('fails rather than returning a partial history on later-page failure',async()=>{
 vi.mocked(queryChain).mockResolvedValueOnce({events:{nodes:[node(1)],pageInfo:{hasPreviousPage:true,startCursor:'next'}}}).mockRejectedValueOnce(Error('unavailable'));
 await expect(readEventPage(type,null,2,true)).rejects.toThrow('unavailable');
});
it('rejects stalled/incompatible cursors and malformed events',async()=>{
 vi.mocked(queryChain).mockResolvedValue({events:{nodes:[],pageInfo:{hasPreviousPage:true,startCursor:'next'}}});
 await expect(readEventPage(type)).rejects.toThrow(/stalled/);
 await expect(readEventPage(type,{graphql:'x',type:'wrong',descending:true})).rejects.toThrow(/cursor/);
 vi.mocked(queryChain).mockResolvedValue({events:{nodes:[{}],pageInfo:{hasPreviousPage:false}}});await expect(readEventPage(type)).rejects.toThrow(/incomplete/);
});
