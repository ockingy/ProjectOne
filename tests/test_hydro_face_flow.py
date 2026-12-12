import sys, unittest
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
from hydro_face_flow import Network

class FaceFlowTests(unittest.TestCase):
    def network(self,factor=100.,n=.025):
        levels=np.array([0.,1.,2.])
        storage=np.tile((levels+2.)[:,None]*10000.,(1,2))
        return Network(levels,storage,[0],[1],np.full((3,1),factor),connected=[True],manning=n)

    def test_analytical_two_cells(self):
        m=self.network()
        v=m.volume([1.2,.8])
        dt=60.
        out,q=m.step(v,dt)
        # Uniform storage: final head difference = .4 - 2*transfer/10000.
        # Solve m^2 + 2*C^2*m/10000 - .4*C^2 = 0.
        C=dt*100/.025/np.sqrt(100.)
        a=C*C/10000
        expected=-a+np.sqrt(a*a+.4*C*C)
        self.assertAlmostEqual(q[0]*dt,expected,places=8)
        self.assertAlmostEqual(out.sum(),v.sum(),places=8)
        self.assertGreaterEqual(m.stage(out)[0],m.stage(out)[1])
        self.assertLess(m.energy(out),m.energy(v))
        print("Synthetic analytical transfer m3:",q[0]*dt,"final stages:",m.stage(out).tolist())

    def test_equal_stage_closed_face_and_reverse(self):
        m=self.network()
        v=m.volume([1.,1.])
        out,q=m.step(v,600.)
        np.testing.assert_array_equal(out,v)
        np.testing.assert_array_equal(q,[0.])
        v=m.volume([.8,1.2])
        out,q=m.step(v,60.)
        self.assertLess(q[0],0.)
        z=self.network(0.)
        np.testing.assert_array_equal(z.step(v,60.)[0],v)

    def test_narrow_channel_and_roughness_reduce_exchange(self):
        m=self.network(); v=m.volume([1.2,.8])
        broad=m.step(v,5.)[1][0]
        narrow=self.network(25.).step(v,5.)[1][0]
        rough=self.network(100.,.05).step(v,5.)[1][0]
        self.assertTrue(0<narrow<rough<broad)

    def test_closed_network_relaxes_without_overshoot(self):
        l=np.array([0.,1.,2.])
        s=np.tile((l+2.)[:,None]*10000.,(1,4))
        m=Network(l,s,[0,1,2],[1,2,3],np.full((3,3),100.),connected=[True]*3)
        v=m.volume([1.8,1.4,.6,.2]); initial=v.sum()
        for i in range(100):
            energy=m.energy(v)
            v,_=m.step(v,30.,reverse=bool(i%2))
            self.assertLessEqual(m.energy(v),energy+1e-7)
        np.testing.assert_allclose(m.stage(v),1.,atol=.001)
        self.assertAlmostEqual(v.sum(),initial,places=7)
        print("Synthetic four-cell final stage spread m:",np.ptp(m.stage(v)),
              "mass residual m3:",v.sum()-initial)

    def test_reject_unknown_dry_duplicate_and_capacity(self):
        l=[0.,1.];s=[[1.,1.],[2.,2.]]
        for a,b,k,known in [([0],[1],[[1.],[1.]],[False]),
                            ([0,1],[1,0],[[1.,1.],[1.,1.]],[True,True]),
                            ([0],[1],[[2.],[1.]],[True])]:
            with self.assertRaises(ValueError):
                Network(l,s,a,b,k,connected=known)
        with self.assertRaises(ValueError):
            Network(l,[[0.,1.],[2.,2.]],[0],[1],[[1.],[1.]],connected=[True])
        # Differing storage capacities cannot contain the equilibrium within
        # the declared range if one cell is at its lowest allowable volume?
        # In a shared stage range the equilibrium is always in range.
        # Out-of-range input must nevertheless fail before exchanging mass.
        m=self.network()
        with self.assertRaises(ValueError):m.step([1.,30000.],10.)
        with self.assertRaises(ValueError):m.step(m.volume([1.,1.]),0.)

    def test_sampled_geometry_couples_to_flow(self):
        from hydro_subgrid import curves
        from hydro_face_geometry import face_curves
        l=np.array([0.,1.,2.])
        # Two 100 m cells, each 50x50 native samples; half a face has a bank.
        bed=np.full((1,50,2,50),-2.)
        _,_,_,v=curves(bed,l)
        left=np.full((1,50),-2.);right=left.copy();right[:,25:]=1.
        _,_,_,narrow=face_curves(left,right,l)
        _,_,_,wide=face_curves(left,left,l)
        a=Network(l,v[:,0,:],[0],[1],narrow,connected=[True])
        b=Network(l,v[:,0,:],[0],[1],wide,connected=[True])
        initial=a.volume([1.2,.8])
        va,qa=a.step(initial,10.)
        vb,qb=b.step(initial,10.)
        self.assertTrue(0<qa[0]<qb[0])
        self.assertAlmostEqual(va.sum(),vb.sum(),places=8)
        print("Synthetic narrow/wide discharge m3/s:",qa[0],qb[0])

if __name__=="__main__":unittest.main()
