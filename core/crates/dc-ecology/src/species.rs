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
    /// Main leaf lobe semiaxes in outward, vertical and tangential order.
    pub lobe: Vec3,
    pub droop: f32,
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
                branch_joints: [0.36, 0.56],
                branch_tips: [0.64, 0.78],
                reach: [0.24, 0.20],
                lobe: Vec3::new(0.14, 0.15, 0.14),
                droop: 0.04,
                bark: [0.43, 0.39, 0.32],
                greens: [[0.19, 0.30, 0.12], [0.42, 0.52, 0.23]],
            },
            Self::Poplar => Form {
                height: [12.0, 17.0],
                trunk_radius: 0.017,
                lean: 0.014,
                branches: 5,
                branch_joints: [0.34, 0.66],
                branch_tips: [0.50, 0.81],
                reach: [0.092, 0.046],
                lobe: Vec3::new(0.083, 0.165, 0.081),
                droop: 0.022,
                bark: [0.53, 0.50, 0.41],
                greens: [[0.19, 0.33, 0.16], [0.41, 0.55, 0.28]],
            },
            Self::Pagoda => Form {
                height: [7.5, 11.0],
                trunk_radius: 0.024,
                lean: 0.055,
                branches: 4,
                branch_joints: [0.35, 0.48],
                branch_tips: [0.69, 0.77],
                reach: [0.29, 0.26],
                lobe: Vec3::new(0.176, 0.112, 0.154),
                droop: 0.047,
                bark: [0.37, 0.30, 0.23],
                greens: [[0.16, 0.30, 0.12], [0.33, 0.49, 0.21]],
            },
            Self::Camphor => Form {
                height: [8.0, 12.0],
                trunk_radius: 0.025,
                lean: 0.029,
                branches: 6,
                branch_joints: [0.32, 0.55],
                branch_tips: [0.60, 0.77],
                reach: [0.21, 0.20],
                lobe: Vec3::new(0.15, 0.17, 0.15),
                droop: 0.035,
                bark: [0.34, 0.28, 0.23],
                greens: [[0.12, 0.23, 0.14], [0.29, 0.44, 0.25]],
            },
            Self::Willow => Form {
                height: [7.5, 11.5],
                trunk_radius: 0.023,
                lean: 0.063,
                branches: 5,
                branch_joints: [0.34, 0.51],
                branch_tips: [0.70, 0.78],
                reach: [0.27, 0.24],
                lobe: Vec3::new(0.108, 0.176, 0.11),
                droop: 0.146,
                bark: [0.37, 0.31, 0.24],
                greens: [[0.22, 0.34, 0.13], [0.48, 0.56, 0.25]],
            },
        }
    }
}
