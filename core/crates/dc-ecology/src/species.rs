use dc_math::Vec3;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Species {
    Plane,
    Poplar,
    Pagoda,
    Camphor,
    Willow,
}

pub(crate) struct Form {
    pub height: [f64; 2],
    pub trunk_radius: f32,
    pub lean: f32,
    pub branches: usize,
    pub branch_joints: [f32; 2],
    pub branch_tips: [f32; 2],
    pub reach: [f32; 2],
    pub fork_spread: f32,
    /// Leaf cluster radii in outward, vertical and tangential order.
    pub cluster: Vec3,
    pub droop: f32,
    pub leaf_aspect: f32,
    pub bark: [f32; 3],
    /// Shaded and sunlit leaves, respectively.
    pub greens: [[f32; 3]; 2],
}

impl Species {
    pub const ALL: [Self; 5] = [
        Self::Plane,
        Self::Poplar,
        Self::Pagoda,
        Self::Camphor,
        Self::Willow,
    ];

    /// The mature street-tree height range in metres used by the planner.
    pub fn height_range(self) -> [f64; 2] {
        self.form().height
    }

    /// Wood and crown dimensions are given as fractions of the tree height.
    pub(crate) fn form(self) -> Form {
        match self {
            Self::Plane => Form {
                height: [9.0, 13.0],
                trunk_radius: 0.026,
                lean: 0.037,
                branches: 5,
                branch_joints: [0.33, 0.58],
                branch_tips: [0.667, 0.833],
                reach: [0.24, 0.20],
                fork_spread: 0.091,
                cluster: Vec3::new(0.071, 0.064, 0.064),
                droop: 0.035,
                leaf_aspect: 0.38,
                bark: [0.43, 0.39, 0.32],
                greens: [[0.22, 0.29, 0.14], [0.45, 0.53, 0.27]],
            },
            Self::Poplar => Form {
                height: [12.0, 17.0],
                trunk_radius: 0.017,
                lean: 0.014,
                branches: 5,
                branch_joints: [0.33, 0.71],
                branch_tips: [0.52, 0.88],
                reach: [0.084, 0.037],
                fork_spread: 0.039,
                cluster: Vec3::new(0.043, 0.081, 0.041),
                droop: 0.018,
                leaf_aspect: 0.30,
                bark: [0.53, 0.50, 0.41],
                greens: [[0.20, 0.31, 0.18], [0.42, 0.54, 0.34]],
            },
            Self::Pagoda => Form {
                height: [7.5, 11.0],
                trunk_radius: 0.024,
                lean: 0.055,
                branches: 4,
                branch_joints: [0.34, 0.50],
                branch_tips: [0.726, 0.813],
                reach: [0.30, 0.25],
                fork_spread: 0.114,
                cluster: Vec3::new(0.095, 0.041, 0.078),
                droop: 0.021,
                leaf_aspect: 0.27,
                bark: [0.37, 0.30, 0.23],
                greens: [[0.17, 0.28, 0.13], [0.37, 0.51, 0.25]],
            },
            Self::Camphor => Form {
                height: [8.0, 12.0],
                trunk_radius: 0.025,
                lean: 0.029,
                branches: 6,
                branch_joints: [0.31, 0.58],
                branch_tips: [0.638, 0.86],
                reach: [0.20, 0.16],
                fork_spread: 0.092,
                cluster: Vec3::new(0.080, 0.080, 0.076),
                droop: 0.034,
                leaf_aspect: 0.33,
                bark: [0.34, 0.28, 0.23],
                greens: [[0.14, 0.23, 0.15], [0.33, 0.47, 0.28]],
            },
            Self::Willow => Form {
                height: [7.5, 11.5],
                trunk_radius: 0.023,
                lean: 0.063,
                branches: 5,
                branch_joints: [0.33, 0.49],
                branch_tips: [0.736, 0.842],
                reach: [0.25, 0.21],
                fork_spread: 0.076,
                cluster: Vec3::new(0.049, 0.101, 0.046),
                droop: 0.155,
                leaf_aspect: 0.16,
                bark: [0.37, 0.31, 0.24],
                greens: [[0.21, 0.31, 0.16], [0.43, 0.53, 0.28]],
            },
        }
    }
}
